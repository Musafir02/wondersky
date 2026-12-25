import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Replay identical ticks, including a turn inside one cell and a portrait view.
// Compare raw WebGL output, without DOM overlays or the live FPS meter.
const [url = 'http://localhost:3000/', dir = 'checks/vegetation', ticks = '12', size = '640', otherUrl, otherDir] = process.argv.slice(2)
const frames = Number(ticks)
const landscape = Number(size)
const portrait = Math.round(landscape * 9 / 16)
assert.ok(Number.isInteger(frames) && frames > 3)

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--enable-webgl-developer-extensions'],
})
async function setup(url, dir) {
  await mkdir(dir, { recursive: true })
  const page = await browser.newPage({ viewport: { width: landscape, height: portrait } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/game/main.js*', async route => {
    const response = await route.fetch()
    const body = (await response.text())
      .replace('const clock =', 'window.bench = { game, renderer, camera }; const clock =')
      .replace('clock.getDelta()', '1 / 60')
      .replace('if (frames > 12)', 'if (false)')
    await route.fulfill({ response, body })
  })
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => {
      if (fn.name === 'tick') window.draw = fn
      else return raf(fn)
    }
  })
  // Matched resolution for comparisons against older builds.
  const target = new URL(url)
  if (!target.searchParams.has('quality')) target.searchParams.set('quality', 'high')
  await page.goto(target.href, { timeout: 180000 })
  await page.waitForSelector('#hud:not([hidden])', { timeout: 180000 })
  await page.evaluate(() => {
    const { renderer, camera } = bench
    const gl = renderer.getContext()
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    bench.device = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    bench.pending = []
    bench.collect = async () => {
      const values = {}
      if (!timer) return null
      let invalid = false
      for (const [key, query] of bench.pending) {
        for (let i=0; i<50 && !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE); i++) {
          await new Promise(resolve => setTimeout(resolve, 2))
        }
        if (gl.getParameter(timer.GPU_DISJOINT_EXT) || !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) invalid = true
        if (!invalid) (values[key] ??= []).push(gl.getQueryParameter(query,gl.QUERY_RESULT) / 1e6)
        gl.deleteQuery(query)
      }
      bench.pending.length = 0
      return invalid ? null : values
    }
    const render = renderer.render.bind(renderer)
    renderer.render = (scene, view) => {
      const key = view === camera ? 'main' : view.isPerspectiveCamera ? 'mirror' :
        view.layers.isEnabled(4) ? 'trees' : view.layers.isEnabled(3) ? 'region' : 'player'
      const query = timer && bench.measure && gl.createQuery()
      if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
      renderer.info.reset()
      render(scene, view)
      if (query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT)
        bench.pending.push([key, query])
      }
      const { triangles, calls } = renderer.info.render
      bench.triangles += triangles
      bench.calls += calls
      if (view === camera) bench.main = triangles
    }
  })
  return { page, dir, results: [], errors }
}

try {
  const builds = [await setup(url, dir)]
  if (otherUrl) builds.push(await setup(otherUrl, otherDir))
  const cases = [
    ['river', 0], ['meadow', 1], ['garden', 1, [-127, 58, -.98]],
    ['turn', 1, [-127, 58, 2.16]], ['forest', 2], ['bridge', 7],
    ['coast', 5], ['ice', 4], ['portrait', 0],
    ['gorge', 6], ['blackpine', 10, [142, 71, .8]], ['shore', 0, [-9, 88, 1.54]],
  ]
  const requested = process.env.VIEWS?.split(',')
  const selected = cases.filter(([name]) => !requested || requested.includes(name))
  assert.ok(selected.length, 'No matching benchmark views')
  for (const [i, [name, index, entry]] of selected.entries()) {
    const order = i % 2 ? builds.slice().reverse() : builds
    for (const build of order) await measure(build, name, index, entry)
  }
  for (const { dir, errors, results } of builds) {
    assert.deepEqual(errors, [])
    await writeFile(dir + '/results.json', JSON.stringify(results, null, 2))
  }

  async function measure({ page, dir, results }, name, index, entry) {
    await page.bringToFront()
    const width = name === 'portrait' ? portrait : landscape
    const height = name === 'portrait' ? landscape : portrait
    if (page.viewportSize().width !== width) await page.setViewportSize({ width, height })
    await page.waitForFunction(([w, h]) => {
      const canvas = bench.renderer.domElement
      return canvas.clientWidth === w && canvas.clientHeight === h && bench.camera.aspect === w / h
    }, [width, height])
    const { png, ...row } = await page.evaluate(async ({ name, index, entry, frames }) => {
      const { game, renderer } = bench
      const gl = renderer.getContext()
      const pixel = new Uint8Array(4)
      const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      game.travel(index, entry)
      finish()
      const samples = [], totals = []
      for (let i = 0; i < frames; i++) {
        bench.measure = i >= 3
        bench.calls = bench.triangles = 0
        const start = performance.now()
        draw()
        if (!bench.main || !bench.calls) throw Error('No frame rendered')
        finish()
        if (bench.measure) {
          samples.push(performance.now() - start)
          totals.push(bench.triangles)
        }
      }
      return {
        name, frames, totals, resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight], camera: [...bench.camera.matrixWorld.elements, ...bench.camera.projectionMatrix.elements], main: bench.main, total: bench.triangles, calls: bench.calls,
        png: renderer.domElement.toDataURL().split(',')[1],
        ms: samples, gpuMs: await bench.collect(), device: bench.device,
      }
    }, { name, index, entry, frames })
    await writeFile(dir + '/' + name + '.png', Buffer.from(png, 'base64'))
    results.push(row)
    const median = values => values.slice().sort((a,b) => a-b)[Math.floor(values.length / 2)]
    console.log(dir, name, row.main, row.calls, median(row.ms).toFixed(2), row.gpuMs?.main && median(row.gpuMs.main).toFixed(2))
  }
} finally {
  await browser.close()
}
