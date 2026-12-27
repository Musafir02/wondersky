import assert from 'node:assert/strict'
import * as T from 'three'
import { graphics, quality, multisampled, grassRange, grassReach, grassBlades } from '../game/quality.js'
import { reflectionCache } from '../game/pass-cache.js'
import { pixelCutoff, tooSmall } from '../src/visibility.js'

const elements = { graphics: {}, applyGraphics: {}, graphicsStatus: {}, renderStats: {} }
globalThis.document = { getElementById: id => elements[id] }
globalThis.matchMedia = () => ({ matches: false })
globalThis.innerWidth = 1920
globalThis.innerHeight = 1080
globalThis.devicePixelRatio = 1
const canvas = { style: {} }
const renderer = {
  domElement: canvas,
  info: { render: { calls: 80, triangles: 150000 }, reset() {} },
  setDrawingBufferSize(w, h, ratio) {
    canvas.width = Math.floor(w * ratio)
    canvas.height = Math.floor(h * ratio)
  },
}
function configure(name, device = 'SwiftShader') {
  globalThis.location = { href: 'https://example.org/?quality=' + name }
  const options = graphics()
  renderer.getContext = () => ({
    getParameter: () => device,
    getExtension: () => ({}),
    getContextAttributes: () => ({ antialias: options.antialias }),
  })
  const display = options.configure(renderer)
  display.resize()
  return display
}

const auto = configure('auto')
assert.equal(quality, 1)
assert.equal(multisampled, false)
assert.equal(canvas.width, 1440)
assert.equal(canvas.style.width, '1920px')
for (let i = 1; i <= 19; i++) auto.sample(i * 500)
assert.equal(canvas.width, 1152)
assert.match(elements.renderStats.textContent, /500 ms.*80 draws.*150k/)
auto.sample(0)
for (let i = 0; i <= 60; i++) auto.sample(50000 + i * 17)
assert.ok(canvas.width > 1152)
const camera = new T.PerspectiveCamera(60, 1, .1, 500)
const speck = new T.Box3(new T.Vector3(0, 0, -200), new T.Vector3(.1, .1, -199.9))
assert.ok(tooSmall(speck, camera, pixelCutoff(camera, canvas.height)))
const sky = {
  lightTint: { value: new T.Vector3() }, sun: { value: new T.Vector3() },
  skyState: { value: new T.Vector4() },
}
let renders = 0
const refresh = reflectionCache(() => ++renders, camera, sky)
assert.equal(refresh(0, true, true), false)
assert.equal(renders, 0)
configure('auto', 'Dedicated GPU')
assert.equal(quality, 2)
assert.equal(multisampled, false)
assert.equal(refresh(0, true, true), true)
camera.rotation.y += .03
assert.equal(refresh(2, true, false), false)
assert.equal(refresh(4, true, false), true)
const high = configure('high')
assert.equal(quality, 3)
assert.equal(multisampled, true)
for (let i = 1; i <= 10; i++) high.sample(i * 500)
assert.equal(canvas.width, 1920)
assert.equal(pixelCutoff(camera, canvas.height), 0)
assert.equal(grassBlades(), 12)
assert.deepEqual(grassRange, { near: 5, full: 15, reduced: 35, far: 65 })
// Same stratified seeds used by scatter(), with no abrupt whole-cell loss.
const seeds = Array.from({ length: 1000 }, (_, i) => (i + .5) / 1000)
const live = d => seeds.filter(seed => grassReach(seed) > d).length
assert.equal(live(15), 1000)
assert.equal(live(22), 200)
assert.equal(live(35), 40)
assert.equal(live(65), 0)
assert.ok(live(55) < live(35) && live(55) > 0)
configure('medium')
assert.equal(grassBlades(), 10)
configure('low')
assert.equal(grassBlades(), 9)
configure('potato')
assert.equal(quality, 0)
assert.equal(grassBlades(), 8)
console.log('Graphics presets, adaptive scaling, profiler, projected culling and reflection limits passed')
