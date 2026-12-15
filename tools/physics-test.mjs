import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMotion, dropLedge, resetBody, startSlide, stepMotion, toggleGlider } from '../game/physics.js'
import { sculptGorge } from '../game/gorge-terrain.js'
import { mulberry32 } from '../src/core.js'
import { vegetationContact } from '../src/brush.js'

const idle = { wx: 0, wz: 0, sprint: false, hold: false }
const go = { wx: 0, wz: -1, sprint: true, hold: false }
const open = (height = () => 0) => ({ height, resolve: (x, z) => [x, z] })
const flat = open()
function spawn(env = flat, x = 0, z = 0) {
  return { ...createMotion(), x, z, y: env.height(x, z) }
}
function run(p, cmd, env, seconds, watch = () => {}, fps = 60) {
  for (let i = 1; i <= Math.round(seconds * fps); i++) {
    stepMotion(p, cmd, env, 1 / fps)
    watch(p, i / fps)
  }
}
function check(label, n, lo, hi) {
  console.log(label, Number(n.toFixed(3)))
  assert.ok(n >= lo && n <= hi, label + ' outside range: ' + n)
}
function sprint() {
  const p = spawn()
  run(p, go, flat, 2)
  return p
}
{
  const p = spawn()
  let fast, stop
  run(p, go, flat, 2, (q, t) => {
    if (q.speed >= 7) fast ??= t
  })
  check('0 to 7 m/s (s)', fast, 0.26, 0.4)
  check('sprint speed (m/s)', p.speed, 7.6, 7.9)
  const z0 = p.z
  run(p, idle, flat, 1, (q, t) => {
    if (q.speed < 0.15) stop ??= t
  })
  check('braking distance (m)', z0 - p.z, 1.45, 2.05)
  check('braking time (s)', stop, 0.45, 0.72)
  const spread = [24, 30, 60, 90, 120, 144].map((fps) => {
    const q = spawn()
    run(q, go, flat, 2.5, () => {}, fps)
    return q.z
  })
  check('frame rate spread (m)', Math.max(...spread) - Math.min(...spread), 0, 0.05)
}
for (const hold of [true, false]) {
  const p = sprint()
  p.buffer = 0.16
  let peak = 0,
    landed,
    airtime
  run(p, { ...go, hold }, flat, 1.2, (q, t) => {
    peak = Math.max(peak, q.y)
    if (q.air) airtime = t
    else landed ??= q.speed
  })
  check(hold ? 'held jump (m)' : 'tap jump (m)', peak, hold ? 1.38 : 0.6, hold ? 1.59 : 0.77)
  if (hold) {
    check('flight (s)', airtime, 0.74, 0.85)
    check('landing speed retained', landed / 7.72, 0.8, 0.91)
  }
}
{
  const p = sprint()
  const z0 = p.z
  let duration = 0,
    distance = 0
  startSlide(p)
  run(p, idle, flat, 1.6, (q, t) => {
    if (q.sliding) {
      duration = t
      distance = z0 - q.z
    }
  })
  check('flat slide distance (m)', distance, 6.6, 8.1)
  check('flat slide time (s)', duration, 1.22, 1.4)
  const cancel = sprint()
  startSlide(cancel)
  const v = cancel.speed
  cancel.sliding = false
  startSlide(cancel)
  assert.equal(cancel.speed, v)
  assert.ok(!cancel.sliding)
  const down = open((x, z) => 100 + z * 0.4)
  const q = spawn(down)
  startSlide(q)
  run(q, idle, down, 1)
  check('downhill slide (m/s)', q.speed, 7.5, 9.7)
}
for (const [grade, lo, hi] of [
  [0.4, 5.45, 6],
  [1.5, .55, .57],
  [4.5, .21, .23],
  [-1.5, .55, .57],
  [-4.5, .21, .23],
]) {
  const env = open((x, z) => 200 - grade * z)
  const p = spawn(env)
  run(p, go, env, 3)
  check('climb speed, grade ' + grade, -p.vz, lo, hi)
}
{
  const hill = open((x, z) => 5 + Math.min(6, Math.max(0, -3 * z)))
  const p = spawn(hill, 0, 2)
  let climbed = false
  run(p, { ...go, sprint: false }, hill, 13, (q) => {
    if (q.scramble > 0.95) climbed = true
    assert.ok(q.grounded)
  })
  assert.ok(climbed && p.y === 11 && p.scramble < 0.01 && p.speed > 4)
}
{
  const p = spawn()
  p.y = 5
  p.air = true
  const lake = open(() => -4)
  let depth = 0
  run(p, idle, lake, 3, (q) => (depth = Math.min(depth, q.y)))
  check('dive (m)', depth, -1.1, -0.35)
  check('float (m)', p.y, -0.2, -0.16)
  assert.ok(p.swim)
}
{
  const env = {
    ...flat,
    resolve: (x, z) => {
      const r = Math.hypot(x, z + 7)
      return r < 0.5 ? [(0.5 * x) / r, -7 + (0.5 * (z + 7)) / r] : [x, z]
    },
  }
  const p = spawn()
  run(p, go, env, 2.5)
  check('head-on speed', p.speed, 0, 0.03)
  const q = spawn(env, 0.25)
  let slow = 99
  run(q, go, env, 2.5, (q, t) => {
    if (t > 0.8) slow = Math.min(q.speed, slow)
  })
  check('glancing contact speed', slow, 1, 7.5)
  assert.ok(q.z < -10)
}
{
  const q = sprint()
  q.buffer = 0.16
  const cmd = { ...go, hold: true }
  run(q, cmd, flat, 0.73)
  q.buffer = 0.16
  run(q, cmd, flat, 0.2)
  assert.ok(q.air && q.vy > 0, 'buffered jump failed')
  const p = sprint()
  p.y = 10
  const edgeZ = p.z - 0.04
  const edge = open((x, z) => (z < edgeZ ? 5 : 10))
  const fall = { ...p }
  const shore = open((x, z) => (z < edgeZ ? -4 : 10))
  run(fall, go, shore, 0.25)
  assert.ok(fall.air && fall.y > 8 && !fall.swim, 'swam before reaching water')
  run(fall, go, shore, 1)
  assert.ok(fall.swim)
  stepMotion(p, go, edge, 0.03)
  assert.ok(p.air)
  p.buffer = 0.16
  stepMotion(p, cmd, edge, 0.02)
  assert.ok(p.vy > 0, 'late jump failed')
}
for (const fps of [24, 60, 120]) {
  const wall = open((x, z) => 10 - 2 * z)
  const p = spawn(wall)
  run(p, go, wall, 10, undefined, fps)
  assert.ok(p.exhausted && p.speed === 0)
  const resting = p.y
  run(p, idle, wall, 3, undefined, fps)
  assert.ok(p.stamina >= .3 && !p.exhausted && p.y === resting)
  run(p, go, wall, .5, undefined, fps)
  assert.ok(p.y > resting)

  // A jump from rest reaches the lip but cannot clear the 3 m wall.
  const ledge = {
    height: (x, z) => z < -.5 ? 3 : 0,
    resolve: (x, z, y) => [x, y < 2.76 ? Math.max(-.27, z) : z],
  }
  const q = spawn(ledge)
  q.buffer = .16
  run(q, { ...go, sprint: false, hold: true }, ledge, .5, undefined, fps)
  assert.ok(q.climb?.hanging && q.stamina < 1 && !q.grounded)
  const falling = structuredClone(q)
  dropLedge(falling)
  run(falling, go, ledge, .2, undefined, fps)
  assert.ok(falling.air && !falling.climb && falling.y < q.y)
  const tired = structuredClone(q)
  tired.stamina = .01
  run(tired, idle, ledge, 1, undefined, fps)
  assert.ok(!tired.climb && tired.grounded && tired.y === 0)
  q.buffer = .16
  run(q, idle, ledge, .9, undefined, fps)
  assert.ok(q.grounded && !q.climb && q.y === 3 && q.z < -.5)
  resetBody(q)
  assert.equal(q.stamina, 1)
}
const field = new Int16Array(readFileSync('public/maps/height.bin').buffer)
sculptGorge(field)
const terrain = open((x, z) => {
  x += 1024
  z += 1024
  const i = Math.floor(z) * 2049 + Math.floor(x)
  const a = x % 1,
    b = z % 1
  return (
    ((1 - b) * ((1 - a) * field[i] + a * field[i + 1]) +
      b * ((1 - a) * field[i + 2049] + a * field[i + 2050])) /
    64
  )
})
// On this face the old downhill drift pushed the player back even at full input.
for (const fps of [24, 60, 120]) {
  const p = spawn(terrain, 809, 365)
  const base = p.y
  run(p, { ...go, sprint: false }, terrain, 3, (q) => {
    assert.ok(q.grounded && q.y >= base)
  }, fps)
  check('height gained at ' + fps + ' fps', p.y - base, 1.65, 1.9)
  assert.ok(p.scramble > 0.95)
  run(p, idle, terrain, 0.25)
  const hold = p.y
  run(p, idle, terrain, 1)
  assert.equal(p.y, hold)
  assert.ok(p.scramble > 0.95 && p.surfaceSpeed === 0)
  run(p, { ...idle, wz: 1 }, terrain, 0.5)
  assert.ok(p.y < hold && p.scramble < 0.01)
}
{
  const p = spawn(terrain, 478, -631)
  p.buffer = 0.16
  run(p, go, terrain, 0.25)
  check('mantle blend', p.hang, 0.97, 1)
  run(p, idle, terrain, 0.5)
  assert.ok(!p.climb && p.grounded && p.y > 259)
}
// Face downhill at Icefall Pass. A free glide should clear the shoulder.
for (const fps of [24, 60, 120]) {
  const p = spawn(terrain, 483, -631)
  toggleGlider(p, -0.94, terrain.height)
  run(p, idle, terrain, 6, (q) => assert.ok(q.gliding && q.air), fps)
  check('glide clearance at ' + fps + ' fps', p.lift, 12, 26)
  assert.equal(p.wing, 1)
  run(p, { ...idle, steer: 1, forward: 1 }, terrain, 0.5)
  assert.ok(p.heading > -0.7 && p.bank > 0 && p.speed > 11)
  toggleGlider(p, p.heading, terrain.height)
  run(p, idle, terrain, 0.4)
  assert.ok(!p.gliding && p.vy < -7 && p.wing === 0)
  toggleGlider(p, p.heading, terrain.height)
  assert.ok(p.gliding && p.vy <= 0)
  resetBody(p)
  assert.ok(!p.gliding && p.wing === 0 && p.bank === 0)
}
{
  const plateau = open(() => 45)
  const p = spawn(plateau)
  toggleGlider(p, 0, plateau.height)
  assert.ok(!p.gliding && p.grounded, 'launched on flat ground')
  for (const bottom of [2, -4]) {
    const cliff = open((x, z) => z < -1 ? bottom : 14)
    const q = spawn(cliff)
    toggleGlider(q, 0, cliff.height)
    run(q, idle, cliff, 3)
    assert.ok(q.gliding && q.z < -29)
    run(q, idle, cliff, 8)
    assert.ok(!q.gliding && !q.air && q.wing === 0)
    assert.ok(bottom < 0 ? q.swim : q.grounded)
  }
}
const random = mulberry32(325)
let peak = 0
for (let i = 0; i < 400; i++) {
  const p = spawn(terrain, random() * 1660 - 830, random() * 1200 - 860)
  const a = random() * Math.PI * 2
  const input = { wx: Math.sin(a), wz: Math.cos(a), sprint: true, hold: random() > 0.5 }
  run(p, input, terrain, 1)
  if (i % 2 === 0) startSlide(p)
  else p.buffer = 0.16
  run(p, input, terrain, 2, (q) => {
    assert.ok(Number.isFinite(q.x + q.y + q.z + q.vy + q.heading + q.pull))
    peak = Math.max(peak, q.speed)
  })
}
check('400 terrain runs, peak speed', peak, 7, 13.51)

function contactTest(fps) {
  const uniforms = {}
  const touch = vegetationContact(uniforms)
  const p = spawn(flat, -2, -2)
  const pixels = uniforms.brushMap.value.image.data
  const peak = () => {
    let pressure = 0
    for (let i = 2; i < pixels.length; i += 4) pressure = Math.max(pressure, pixels[i])
    return pressure
  }
  const dt = 1 / fps
  touch(p, dt, -3)
  assert.equal(peak(), 0)
  p.grounded = false
  touch(p, dt, 0)
  assert.equal(peak(), 0)
  p.grounded = true
  touch(p, dt, 0)
  const standing = peak()
  p.gait = 7.7
  p.z -= p.gait * dt
  touch(p, dt, 0)
  const sprinting = peak()
  startSlide(p)
  p.z -= p.gait * dt
  touch(p, dt, 0)
  const sliding = peak()
  assert.ok(standing > 0 && standing < sprinting && sprinting < sliding)
  assert.ok(pixels.some((v, i) => i % 4 === 1 && v < 55 && pixels[i + 1] > 210))
  p.grounded = false
  for (let i = 0; i < fps; i++) touch(p, dt, 0)
  assert.ok(peak() < sliding * .46 && peak() > sliding * .4)
  for (let i = 0; i < 4 * fps; i++) touch(p, dt, 0)
  assert.equal(peak(), 0)
  p.grounded = true
  touch(p, dt, 0)
  const footprint = pixels.filter((v, i) => i % 4 === 2 && v > 0).length
  p.x += 100
  touch(p, dt, 0)
  assert.equal(pixels.filter((v, i) => i % 4 === 2 && v > 0).length, footprint)
}
for (const fps of [24, 60, 120]) contactTest(fps)
