// Compare live requestAnimationFrame cadence on a fixed, repeatable camera path.
// Example: node tools/frame-bench.mjs http://127.0.0.1:3000/?quality=low checks/low
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const [url, dir, width = '640', count = '10'] = process.argv.slice(2)
const frames = Number(count)
assert.ok(Number.isInteger(frames) && frames >= 5)
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: +width, height: Math.round(width * 9 / 16) } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.text().startsWith('frame ')) console.log(m.text())
  })
  await page.route('**/game/main.js*', async route => {
    const response = await route.fetch()
    const body = (await response.text())
      .replace('clock.getDelta()', '1 / 60')
      .replace('const clock =', 'window.initBench(renderer, camera); const clock =')
      .replace('requestAnimationFrame(tick)', 'if (!window.beginFrame()) return; requestAnimationFrame(tick)')
      .replace('hud.recordFrame(frames)', 'hud.recordFrame(frames); window.endFrame()')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(n => {
    window.initBench = (renderer, camera) => {
      const gl = renderer.getContext()
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const device = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      const canvas = renderer.domElement
      const data = { device, viewport: [innerWidth, innerHeight], samples: [], captures: [] }
      renderer.info.autoReset = false
      let i = 0, start, last
      const warmup = 5
      const end = warmup + n
      window.beginFrame = () => {
        const now = performance.now()
        console.log('frame ' + i, Math.round(now - last))
        last = now
        if (i === warmup || i === end + warmup) start = now
        if (i === end || i === end * 2) data.samples.at(-1).fps = 1000 * n / (now - start)
        if (i === end * 2 + 1) {
          window.result = data
          return false
        }
        renderer.info.reset()
        return true
      }
      window.endFrame = () => {
        const { calls, triangles } = renderer.info.render
        data.samples.push({ calls, triangles, width: canvas.width, height: canvas.height })
        // Readbacks only after timing ends. Start turning after the still capture.
        if (i === end || i === end * 2) {
          data.captures.push({
            matrix: [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements],
            png: canvas.toDataURL().split(',')[1],
          })
          if (i === end) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
        }
        i++
      }
    }
  }, frames)
  await page.goto(url, { timeout: 180000 })
  await page.waitForFunction(() => !!window.result, null, { timeout: 900000, polling: 500 })
  assert.deepEqual(errors, [])
  const result = await page.evaluate(() => window.result)
  const [still, turn] = result.captures
  assert.notDeepEqual(still.matrix, turn.matrix)
  for (const [name, capture] of Object.entries({ still, turn })) {
    await writeFile(dir + '/' + name + '.png', Buffer.from(capture.png, 'base64'))
    delete capture.png
  }
  result.frames = frames
  await writeFile(dir + '/frames.json', JSON.stringify(result, null, 2))
  console.log(result.device, result.samples.filter(s => s.fps))
} finally {
  await browser.close()
}
