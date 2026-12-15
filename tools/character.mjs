import { chromium } from 'playwright'
import fs from 'node:fs'

const shots = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 760 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/game/main.js*', async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    await route.fulfill({
      response,
      body: source
        .replace('clock.getDelta()', '0.01666666667')
        .replace(
          /const clock\s*=/,
          'window.test={game,route,hud,hiker,camera,scene,renderer};const clock=',
        ),
    })
  })
  await page.addInitScript(() => {
    let next
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) => {
      if (fn.name === 'tick') next = fn
      else return raf(fn)
    }
    window.draw = () => next?.()
  })
  await page.goto('http://localhost:3000/')
  await page.waitForFunction(() => !document.querySelector('#loading') || document.querySelector('#loading p'), null, { timeout: 60000 })
  const failure = await page.locator('#loading p').allTextContents()
  if (failure.length) throw Error(failure.join(' '))
  await page.waitForSelector('#hud:not([hidden])', { timeout: 60000 })
  await page.evaluate(() => {
    document.getElementById('hud').style.display = 'none'
    test.game.follow = () => {}
  })
  fs.mkdirSync('checks/character', { recursive: true })
  const views = {
    noon: { az: .8, dist: 4.7, look: .84, fov: 31, keys: [], n: 15, hour: 12, x: -7 },
    night: { az: .8, dist: 4.7, look: .84, fov: 31, keys: [], n: 15, hour: 23, x: -7 },
    wade: { az: 1.18, dist: 4.2, look: .84, fov: 33, keys: [], n: 65, hour: 9, x: -4 },
    swim: { az: .7, dist: 3.5, look: .37, fov: 31, keys: ['KeyW'], n: 85, hour: 13, x: 5 },
    pilot: { az: .32, dist: 3.7, look: 1.04, fov: 29, keys: ['KeyG'], n: 84, hour: 15, start: 4 },
    profile: { az: 1.57, dist: 3.65, look: 1.05, fov: 29, keys: ['KeyG'], n: 75, hour: 15, start: 4 },
    turning: { az: 3.14, dist: 4, look: 1.08, fov: 32, keys: ['KeyG','KeyD'], n: 56, hour: 15, start: 4 },
    glide: { az: .45, dist: 5.4, look: 1.12, fov: 32, keys: ['KeyG'], n: 81, hour: 15, start: 4 },
    front: { az: 0, dist: 3.95, look: 0.95, fov: 30, keys: [], n: 8 },
    three: { az: 0.7, dist: 3.95, look: 0.95, fov: 30, keys: [], n: 8 },
    side: { az: 1.5708, dist: 3.95, look: 0.95, fov: 30, keys: [], n: 8 },
    back: { az: 3.1416, dist: 3.95, look: 0.95, fov: 30, keys: [], n: 8 },
    head: { az: 0.45, dist: 1.25, look: 1.62, fov: 30, keys: [], n: 8 },
    hand: { az: 0.7, dist: 1.1, look: 0.82, fov: 30, keys: [], n: 8 },
    feet: { az: 0.7, dist: 1.5, look: 0.2, fov: 30, keys: [], n: 8 },
    walk: { az: .8, dist: 4.2, look: .95, fov: 30, keys: ['KeyW', 'KeyX'], n: 84 },
    jog: { az: 1.57, dist: 4.2, look: .95, fov: 30, keys: ['KeyW'], n: 75 },
    run: { az: 1.5708, dist: 4.2, look: 0.95, fov: 30, keys: ['KeyW', 'ShiftLeft'], n: 80 },
    runfront: { az: 0.5, dist: 4.2, look: 0.95, fov: 30, keys: ['KeyW', 'ShiftLeft'], n: 84 },
    jump: { az: 1.5708, dist: 3.8, look: 1.0, fov: 30, keys: ['Space'], n: 22 },
    slide: { az: 1.5708, dist: 4.2, look: 0.6, fov: 30, keys: ['KeyC'], n: 14 },
  }
  const list = shots.length ? shots : Object.keys(views)
  for (const name of list) {
    const v = views[name]
    await page.evaluate((v) => {
      test.game.travel(v.start ?? 0)
      const hour = document.getElementById('hour')
      hour.value = v.hour ?? 16.75
      hour.dispatchEvent(new Event('input'))
      if (v.x !== undefined) Object.assign(test.game.player, { x: v.x, y: 0 })
    }, v)
    if (name === 'jump' || name === 'slide') {
      await page.evaluate(() => {
        for (const code of ['KeyW', 'ShiftLeft'])
          window.dispatchEvent(new KeyboardEvent('keydown', { code }))
        for (let i = 0; i < 80; i++) {
          test.game.step(1 / 60)
          test.hiker.pose({ ...test.game.player, speed: test.game.player.gait }, i / 60, 1 / 60)
        }
      })
    }
    await page.evaluate((v) => {
      const { game, hiker, camera } = test
      const p = game.player
      for (const code of v.keys) window.dispatchEvent(new KeyboardEvent('keydown', { code }))
      for (let i = 0; i < v.n; i++) {
        game.step(1 / 60)
        hiker.pose({ ...p, speed: p.gait }, 3 + i / 60, 1 / 60)
      }
      if (v.x === 5 && !p.swim) throw Error('Swimming did not start')
      if (v.start === 4 && !p.gliding) throw Error('Flight did not start')
      const model = hiker.avatar.getObjectByName('Mixamo')
      if (!model.visible || !model.getObjectByName('Beta_Surface')?.isSkinnedMesh ||
          !model.userData.motion) throw Error('Invalid player')
      console.log(model.userData.motion)
      const a = p.heading + v.az
      camera.fov = v.fov
      camera.updateProjectionMatrix()
      camera.position.set(p.x + Math.sin(a) * v.dist, p.y + v.look + (v.x !== undefined ? 0.68 : 0.15), p.z - Math.cos(a) * v.dist)
      camera.lookAt(p.x, p.y + v.look, p.z)
      camera.updateMatrixWorld()
      draw()
      for (const code of v.keys) window.dispatchEvent(new KeyboardEvent('keyup', { code }))
    }, v)
    await page.screenshot({ path: 'checks/character/' + name + '.jpg', quality: 92, timeout: 80000 })
  }
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser.close()
}
