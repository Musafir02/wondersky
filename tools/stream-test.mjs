import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const gpu = process.argv.includes('--webgpu')
const dir = gpu ? 'checks/gpu' : 'checks/stream'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', ...(gpu ? ['--enable-unsafe-webgpu'] : [])],
})
try {
  const page = await browser.newPage({ viewport: { width: 1362, height: 800 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
    if (/GPU|WGSL|shader|error/i.test(m.text())) console.log(m.text().slice(0, 400))
  })
  await page.route('**/game/main.js*', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('const clock =', `const jobs = new Map()
      const prefetch = chunks.prefetch
      chunks.prefetch = (kind, batch) => {
        jobs.set(kind, batch)
        prefetch(kind, batch)
      }
      window.streamTest = { chunks, game, camera, view, jobs, height, scene }
      const clock =`).replace('game.follow()', `game.follow()
      if (streamTest.probe) {
        camera.position.set(64, 6, streamTest.probe)
        camera.rotation.set(0, 0, 0)
        camera.updateMatrixWorld()
      }`)
    await route.fulfill({ response, body })
  })
  await page.goto('http://localhost:3000/' + (gpu ? '?webgpu=1' : ''), { timeout: 90000 })
  await page.waitForSelector('#hud:not([hidden])', { timeout: 90000 })
  const snapshot = async name => {
    const visible = await page.evaluate(async () => {
      const { cellBounds } = await import('/src/visibility.js')
      const { height, view, jobs } = streamTest
      for (const [kind, batch] of jobs) {
        const size = kind === 'grass' ? 8 : 128
        const bounds = cellBounds(height, size, size === 8 ? 6 : .01)
        for (const { x, z } of batch) {
          const scale = size === 8 ? 8 : 1
          if (!view.intersectsBox(bounds(x * scale, z * scale))) return false
        }
      }
      return jobs.size === 2
    })
    assert.ok(visible, name + ' queued offscreen cells')
    const grass = await page.evaluate(() => {
      const { scene, camera } = streamTest
      const seen = new Set()
      const batches = scene.children.filter(mesh => mesh.geometry?.attributes.traits)
      for (const { geometry } of batches) {
        const { root, bend } = geometry.attributes
        for (let i = 0; i < geometry.instanceCount; i++) {
          const x = root.getX(i), y = root.getY(i), z = root.getZ(i)
          const key = x + ',' + z
          if (seen.has(key)) throw Error('Duplicate grass at ' + key)
          seen.add(key)
          const eye = camera.position
          const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z)
          if (d >= 65 || Boolean(bend) !== (d < 5)) throw Error('Incorrect grass LOD at ' + d)
        }
      }
      return { batches: batches.length, count: seen.size }
    })
    assert.equal(grass.batches, 2)
    assert.ok(grass.count > 0)
    await page.screenshot({ path: dir + '/' + name + '.png' })
    console.log(name, await page.evaluate(() => ({
      ...streamTest.chunks.stats, preview: document.querySelector('#gpu-meadow')?.textContent,
      width: document.querySelector('body>canvas').width,
    })))
  }
  await page.waitForFunction(() => streamTest.chunks.stats.generated > 0 && streamTest.chunks.idle || streamTest.chunks.stats.failed)
  if (gpu) {
    await page.waitForFunction(() => !document.querySelector('#gpu-meadow').textContent.includes('Starting'))
    assert.match(await page.locator('#gpu-meadow').textContent(), /[1-9]\d* \/ [1-9]\d*/)
  }
  await snapshot('river')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(650)
  await page.keyboard.up('ArrowRight')
  await snapshot('turn')
  await page.evaluate(() => streamTest.game.travel(1))
  await page.waitForTimeout(1200)
  await snapshot('meadow')
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  await page.waitForTimeout(3800)
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await snapshot('sprint')
  // Cross the 24 m terrain boundary independently of sprint speed and FPS.
  await page.evaluate(() => { streamTest.probe = 32 })
  await page.waitForFunction(() => streamTest.camera.position.z === 32 && streamTest.chunks.idle &&
    streamTest.jobs.get('terrain').some(job => job.x === 0 && job.z === -128 && job.step === 1))
  const before = await page.evaluate(() => {
    streamTest.probe = 14
    return streamTest.chunks.stats.terrain
  })
  await page.waitForFunction(() => streamTest.camera.position.z === 14)
  const stats = await page.evaluate(() => streamTest.chunks.stats)
  console.log('Terrain tiles reused across LOD boundary', stats.terrain - before)
  assert.ok(stats.terrain > before)
  assert.equal(stats.failed, false)
  assert.ok(stats.grass > 0)
  assert.ok(stats.terrain > 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
