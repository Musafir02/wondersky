import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Drive the live controller at fixed intervals and hold rendering between
// screenshots. This makes route validation independent of GPU frame rate.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 }, hasTouch: true })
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
      body: source.replace(/const clock\s*=/, 'window.test={game,route,hud};const clock='),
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
  const result = await page.evaluate(async () => {
    const { trails, biome } = await import('/game/trails.js')
    const { game, route } = test
    const { player: p } = game
    const key = (code, down = true) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    key('Space')
    for (let i = 0; i < 22; i++) game.step(0.017)
    const jump = p.lift
    const routes = trails.map(({ x, z, zone, name }, i) => {
      game.travel(i)
      key('KeyW')
      key('ShiftLeft')
      for (let j = 0; j < 2400; j++) {
        if (Math.hypot(p.x - x, p.z - z) < 3) break
        const angle = Math.atan2(x - p.x, p.z - z) - game.yaw
        key('ArrowLeft', angle < -0.02)
        key('ArrowRight', angle > 0.02)
        game.step(0.02)
      }
      game.clear()
      route.tick(p, 4)
      return { name, target: zone, actual: biome(p), collected: route.visited.has(i) }
    })
    const saved = JSON.parse(localStorage.getItem('alder.survey.1'))
    route.restart()
    game.travel(0)
    key('KeyD')
    for (let i = 0; i < 1400 && !p.swim; i++) game.step(0.02)
    game.clear()
    return { jump, routes, saved, swim: p.swim }
  })
  console.table(result.routes)
  assert.ok(result.jump > 0.75 && result.swim)
  assert.ok(result.routes.every((r) => r.target === r.actual && r.collected))
  assert.deepEqual(result.saved, { visited: [0, 1, 2, 3, 4, 5], active: -1 })
  for (let i = 0; i < 6; i++) {
    await page.evaluate((i) => {
      document.querySelector('#map').click()
      document.querySelectorAll('#locations button')[i].click()
      document.querySelector('#travel').click()
      draw()
    }, i)
    await page.screenshot({ path: `checks/game/entry-${i + 1}.jpg`, quality: 91, timeout: 60000 })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
