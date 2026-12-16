import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Replay identical ticks, including a turn inside one cell and a portrait view.
// Compare raw WebGL output, without DOM overlays or the live FPS meter.
const [url = 'http://localhost:3000/', dir = 'checks/vegetation'] = process.argv.slice(2)
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/game/main.js*', async route => {
    const response = await route.fetch()
    const body = (await response.text())
      .replace('const clock =', 'window.bench = { game, renderer, camera }; const clock =')
      .replace('clock.getDelta()', '1 / 60')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => {
      if (fn.name === 'tick') window.draw = fn
      else return raf(fn)
    }
  })
  await page.goto(url)
  await page.waitForSelector('#hud:not([hidden])', { timeout: 90000 })
  await page.evaluate(() => {
    const { renderer, camera } = bench
    const render = renderer.render.bind(renderer)
    renderer.render = (scene, view) => {
      render(scene, view)
      const { triangles, calls } = renderer.info.render
      bench.triangles += triangles
      bench.calls += calls
      if (view === camera) bench.main = triangles
    }
  })
  const cases = [
    ['river', 0], ['meadow', 1], ['garden', 1, [-127, 58, -.98]],
    ['turn', 1, [-127, 58, 2.16]], ['forest', 2], ['bridge', 7],
    ['coast', 5], ['ice', 4], ['portrait', 0],
  ]
  const results = []
  for (const [name, index, entry] of cases) {
    if (name === 'portrait') await page.setViewportSize({ width: 360, height: 640 })
    const { png, ...row } = await page.evaluate(({ name, index, entry }) => {
      const { game, renderer } = bench
      const gl = renderer.getContext()
      const pixel = new Uint8Array(4)
      const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      game.travel(index, entry)
      finish()
      const samples = []
      for (let i = 0; i < 3; i++) {
        bench.calls = bench.triangles = 0
        const start = performance.now()
        draw()
        finish()
        samples.push(Math.round(performance.now() - start))
      }
      return {
        name, main: bench.main, total: bench.triangles, calls: bench.calls,
        ms: samples.slice(1), png: renderer.domElement.toDataURL().split(',')[1],
      }
    }, { name, index, entry })
    await writeFile(dir + '/' + name + '.png', Buffer.from(png, 'base64'))
    results.push(row)
    console.log(row)
  }
  assert.deepEqual(errors, [])
  await writeFile(dir + '/results.json', JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
