import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (r) =>
    r.request().url() === 'http://localhost:3000/game-offline-test'
      ? r.fulfill({ path: 'Wondersky-Game.html', contentType: 'text/html' })
      : r.abort(),
  )
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(-900))
  })
  await page.addInitScript(() => {
    let next
    window.requestAnimationFrame = (fn) => {
      next = fn
    }
    window.draw = () => next?.()
  })
  const ready = async () =>
    page.waitForFunction(() => !document.querySelector('#loading') && document.querySelector('#hud')?.hidden === false, null, {
      timeout: 60000,
      polling: 250,
    })
  await page.goto('http://localhost:3000/game-offline-test', { timeout: 60000 })
  await ready()
  console.log('Ready offline')
  const shot = async (name) =>
    page.screenshot({ path: '/tmp/' + name + '.jpg', quality: 95, timeout: 80000 })
  await shot('offline')
  await page.keyboard.press('m')
  await shot('offmap')
  await page.evaluate(() => {
    document.querySelectorAll('#locations button')[4].click()
    document.getElementById('travel').click()
    draw()
  })
  await shot('offsnow')
  await page.reload()
  await ready()
  console.log('after reload:', await page.locator('#name').textContent())
  assert.equal(await page.locator('#name').textContent(), 'Reach Icefall Pass')
  await page.setViewportSize({ width: 393, height: 852 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.evaluate(() => {
    document.querySelector('#map').click()
    document.querySelectorAll('#locations button')[0].click()
    document.getElementById('travel').click()
    draw()
  })
  await shot('offphone')
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 3 })
  const tap = async (selector, x, y) => {
    const rect = await page.locator(selector).boundingBox()
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: rect.x + rect.width * x, y: rect.y + rect.height * y }],
    })
  }
  const release = async () =>
    session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await tap('#sprint', 0.5, 0.5)
  await release()
  await tap('#stick', 0.5, 0.1)
  console.log(
    await page.evaluate(() => ({
      active: document.querySelector('#sprint').className,
      joystick: document.querySelector('#stick b').style.transform,
    })),
  )
  // The offline build uses real elapsed time. Leave enough time between
  // manual frames for the runner to accelerate even on a fast renderer.
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(95)
    await page.evaluate(() => draw())
  }
  await release()
  await shot('offrun')
  console.log('after touch', await page.locator('#distance').textContent())
  assert.ok(parseInt(await page.locator('#distance').textContent()) < 47)
  await tap('#slide', 0.5, 0.5)
  await release()
  await page.evaluate(() => draw())
  assert.ok(await page.locator('#slide').evaluate((e) => e.classList.contains('active')))
  await shot('offslide')
  await tap('#jump', 0.5, 0.5)
  await release()
  await page.evaluate(() => draw())
  assert.ok(await page.locator('#slide').evaluate((e) => !e.classList.contains('active')))
  await tap('#map', 0.5, 0.5)
  await release()
  await shot('phoneMap')
  assert.ok(await page.locator('#panel').evaluate((e) => e.open))
  assert.deepEqual(errors, [])
  console.log('Touch controls OK')
} finally {
  await browser.close()
}
