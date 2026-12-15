import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Drive the live controller at fixed intervals and hold rendering between
// screenshots. This makes route validation independent of GPU frame rate.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 608 } })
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
        .replace(/const clock\s*=/, 'window.test={game,route,hud,hiker,camera};const clock='),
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
  await page.waitForSelector('#hud:not([hidden])', { timeout: 60000 })
  async function capture(name, n, keys = [], heading) {
    const state = await page.evaluate(
      ({ n, keys, heading }) => {
        const { game, hiker } = test
        const p = game.player
        for (const code of keys) {
          const up = code.startsWith('-')
          window.dispatchEvent(
            new KeyboardEvent(up ? 'keyup' : 'keydown', { code: up ? code.slice(1) : code }),
          )
        }
        for (let i = 0; i < n; i++) {
          game.step(1 / 60)
          hiker.pose({ ...p, speed: p.gait }, i / 60, 1 / 60)
        }
        if (heading !== undefined) p.heading = game.yaw + heading
        draw()
        return { ...p, fov: test.camera.fov }
      },
      { n, keys, heading },
    )
    console.log(name, state.speed, state.lift, state.slide, state.duck)
    await page.screenshot({ path: 'checks/motion/' + name + '.jpg', quality: 94, timeout: 80000 })
    return state
  }
  await capture('idle', 1)
  await page.click('#sound')
  await page.waitForSelector('#sound.on')
  await capture('front', 4, [], Math.PI)
  await page.evaluate(() => test.game.travel(0))
  const sprint = await capture('sprint', 54, ['KeyW', 'ShiftLeft'])
  assert.ok(sprint.gait > 6 && sprint.fov > 58)
  const slide = await capture('slide', 22, ['KeyC'])
  assert.ok(slide.slide > 0.9)
  const jump = await capture('jump', 21, ['-KeyC', 'Space'])
  assert.ok(jump.lift > 0.85)
  await capture('land', 26, ['-KeyW', '-ShiftLeft', '-Space'])
  await capture('settle', 90)
  const duck = await capture('duck', 30, ['KeyC'])
  assert.ok(duck.duck > 0.9 && duck.lift === 0)
  await page.evaluate(() => test.game.travel(0))
  const motion = await page.evaluate(() => {
    const { game } = test,
      p = game.player
    const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code }))
    function peak(hold) {
      game.travel(0)
      key('Space')
      if (!hold) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))
      let highest = 0
      for (let i = 0; i < 60; i++) {
        game.step(1 / 60)
        highest = Math.max(highest, p.lift)
      }
      return highest
    }
    const tap = peak(false),
      held = peak(true)
    game.travel(1)
    key('ShiftLeft')
    key('KeyW')
    for (let i = 0; i < 360; i++) game.step(1 / 60)
    const drained = p.stamina
    game.clear()
    for (let i = 0; i < 360; i++) game.step(1 / 60)
    const recovered = p.stamina
    game.travel(4)
    key('ArrowRight')
    game.step(0.94 / 1.8)
    game.clear()
    Object.assign(p, { x: 478, z: -631, y: 258.09375, heading: 0 })
    key('KeyW')
    key('Space')
    for (let i = 0; i < 15; i++) game.step(1 / 60)
    const mantle = p.hang
    game.travel(0)
    return { drained, recovered, mantle, tap, held }
  })
  console.log(motion)
  assert.ok(motion.tap > 0.63 && motion.tap < 0.72 && motion.held > 1.15)
  assert.ok(motion.drained < 0.1 && motion.recovered > 0.99 && motion.mantle > 0.94)
  await page.setViewportSize({ width: 393, height: 852 })
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await capture('mobile', 3)
  await page.evaluate(() => {
    document.getElementById('pause').click()
    document.getElementById('outfit').click()
  })
  await capture('hiker', 1)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
