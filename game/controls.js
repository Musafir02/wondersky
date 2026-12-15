import * as T from 'three'
import { forest, height as terrainHeight, camera } from '../src/world.js'
import { surfaceAt, constrainGorge, caveWidth, gorgeX, gorgeZ } from './gorge-terrain.js'
import { clamp } from '../src/core.js'
import { waterLevel, launch } from './alpine.js'
import { trails } from './trails.js'
import { createMotion, resetBody, stepMotion, startSlide, canGlide, toggleGlider } from './physics.js'

const byId = (id) => document.getElementById(id)
export function controls(canvas, obstacles) {
  const player = createMotion()
  const cells = new Map()
  const stepHeight = .24
  function height(x, z) {
    let floor = surfaceAt(x, z, player.y, terrainHeight(x, z))
    const cell = cells.get(Math.floor(x / 8) * 512 + Math.floor(z / 8))
    if (!cell) return floor
    for (const o of cell) {
      if (!o.halfX || o.top <= floor || o.top > player.y + stepHeight) continue
      const [u, v] = local(o, x, z)
      if (Math.abs(u) < o.halfX + .12 && Math.abs(v) < o.halfZ + .12) floor = o.top
    }
    return floor
  }
  function add(item) {
    const radius = item.halfX ? Math.hypot(item.halfX, item.halfZ) + .4 : 0
    for (let i = Math.floor((item.x - radius) / 8); i <= Math.floor((item.x + radius) / 8); i++)
      for (let j = Math.floor((item.z - radius) / 8); j <= Math.floor((item.z + radius) / 8); j++) {
        const key = i * 512 + j
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(item)
      }
  }
  for (let i = 0; i < forest.length; i += 4) {
    const x = forest[i],
      z = forest[i + 1],
      h = forest[i + 2]
    if (h > 4) add({ x, z, r: h * 0.012, top: terrainHeight(x, z) + h })
  }
  obstacles.forEach(add)
  const keys = new Set()
  let yaw = 0,
    pitch = 0,
    run = false,
    dx = 0,
    dz = 0,
    drag = null,
    spaceHeld = false,
    holdTimer = 0
  const stick = byId('stick')
  function center() {
    dx = dz = 0
    stick.firstChild.style.transform = ''
  }
  function clear() {
    keys.clear()
    player.buffer = 0
    spaceHeld = false
    holdTimer = 0
    drag = null
    center()
  }
  function travel(i, entry = trails[i].entry) {
    const [x, z, angle] = entry
    Object.assign(player, { x, z, heading: angle, y: surfaceAt(x, z, Infinity, terrainHeight(x, z)) })
    resetMotion()
    yaw = angle
    pitch = trails[i].pitch ?? 0
    clear()
  }
  function steer(e) {
    const rect = stick.getBoundingClientRect()
    const offsetX = e.clientX - rect.left - rect.width / 2,
      offsetY = e.clientY - rect.top - rect.height / 2
    const size = Math.max(rect.width * 0.33, Math.hypot(offsetX, offsetY))
    dx = offsetX / size
    dz = -offsetY / size
    stick.firstChild.style.transform = `translate(${dx * 30}px,${-dz * 30}px)`
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId)
    steer(e)
  }
  stick.onpointermove = (e) => {
    if (stick.hasPointerCapture(e.pointerId)) steer(e)
  }
  stick.onlostpointercapture = center
  const jumpButton = byId('jump')
  const glide = byId('glide')
  function onLaunch() {
    return player.grounded && Math.abs(player.z - launch[1]) < 5 &&
      player.x > launch[0] - 4 && player.x < launch[0] + 3
  }
  const deploy = () => {
    if (onLaunch()) {
      yaw = Math.PI / 2
      pitch = -.08
    }
    toggleGlider(player, yaw, height)
  }
  glide.onpointerdown = (e) => {
    if (e.button === 0) deploy()
  }
  glide.onclick = (e) => {
    if (e.detail === 0) deploy()
  }
  jumpButton.onpointerdown = jump
  jumpButton.onpointerup = jumpButton.onpointercancel = jumpButton.onpointerleave = release
  const sprintButton = byId('sprint')
  function toggleSprint() {
    run = !run
    sprintButton.classList.toggle('active', run)
    sprintButton.setAttribute('aria-pressed', String(run))
  }
  // Secondary touches while steering don't reliably generate a click.
  sprintButton.onpointerdown = (e) => {
    if (e.button === 0) toggleSprint()
  }
  sprintButton.onclick = (e) => {
    if (e.detail === 0) toggleSprint() // Keyboard or assistive activation.
  }
  function look(right, up) {
    yaw += right * 0.0043
    pitch = clamp(pitch + up * 0.0034, -0.84, 0.46)
  }
  const lookHint = byId('lookHint')
  function dragHint() {
    lookHint.textContent = 'Drag to look'
  }
  if (!canvas.requestPointerLock) dragHint()
  document.addEventListener('pointerlockerror', dragHint)
  document.addEventListener('pointerlockchange', () => {
    drag = null
    lookHint.textContent = document.pointerLockElement === canvas ? 'Esc to pause' : 'Click to look'
  })
  canvas.onmousemove = (e) => {
    if (document.pointerLockElement === canvas) look(e.movementX, -e.movementY)
  }
  canvas.onpointerdown = (e) => {
    if (drag || document.pointerLockElement || e.button !== 0) return
    drag = e
    canvas.setPointerCapture(e.pointerId)
    if (e.pointerType === 'mouse') canvas.requestPointerLock?.()?.catch(dragHint)
  }
  canvas.onpointermove = (e) => {
    if (document.pointerLockElement || drag?.pointerId !== e.pointerId) return
    look(e.clientX - drag.clientX, drag.clientY - e.clientY)
    drag = e
  }
  canvas.onlostpointercapture = (e) => {
    if (drag?.pointerId === e.pointerId) drag = null
  }
  window.addEventListener('keydown', (e) => {
    if (byId('panel').open || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'KeyG' && !e.repeat) deploy()
    if (e.code === 'Space') {
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur()
      e.preventDefault()
      if (!e.repeat) jump()
    }
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') release()
    keys.delete(e.code)
  })
  window.addEventListener('blur', clear)
  function local(o, x, z) {
    return [(x - o.x) * o.c - (z - o.z) * o.s, (z - o.z) * o.c + (x - o.x) * o.s]
  }
  function insideBuilding(x, y, z) {
    const cell = cells.get(Math.floor(x / 8) * 512 + Math.floor(z / 8))
    return cell?.some(o => {
      if (!o.halfX || y < o.bottom || y > o.top) return false
      const [u, v] = local(o, x, z)
      return Math.abs(u) < o.halfX + .25 && Math.abs(v) < o.halfZ + .25
    })
  }
  function resolve(x, z, y) {
    const a = Math.floor(x / 8),
      b = Math.floor(z / 8)
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++) {
        const cell = cells.get(i * 512 + j)
        if (!cell) continue
        for (const o of cell) {
          if (o.top <= y + stepHeight) continue
          if (o.halfX) {
            if (o.bottom > y + 1.6 || i !== a || j !== b) continue
            const [u, v] = local(o, x, z)
            const dx = o.halfX + .23 - Math.abs(u), dz = o.halfZ + .23 - Math.abs(v)
            if (dx > 0 && dz > 0) {
              const du = dx < dz ? Math.sign(u || 1) * dx : 0
              const dv = dx >= dz ? Math.sign(v || 1) * dz : 0
              x += o.c * du + o.s * dv
              z += o.c * dv - o.s * du
            }
            continue
          }
          const distance = Math.hypot(x - o.x, z - o.z)
          const r = o.r + 0.215
          if (distance < r && distance > 0.0001) {
            x = o.x + ((x - o.x) * r) / distance
            z = o.z + ((z - o.z) * r) / distance
          }
        }
      }
    return constrainGorge(clamp(x, -977, 977), clamp(z, -978, 483), player)
  }
  const env = { height, resolve, waterLevel }
  const key = (code) => Number(keys.has(code))

  let climbFraming = 0,
    zoom = 0,
    drop = 0,
    baseFov = 0,
    cameraHeight
  const button = document.createElement('button')
  button.className = 'touch'
  button.setAttribute('aria-label', 'Slide or crouch')
  button.id = 'slide'
  button.innerHTML =
    '<svg viewBox="0 0 24 24"><circle cx="6" cy="5" r="2"/><path d="m7 9 5 8 4-5 5 5M2 16l5-7 7 1M2 21h19"/></svg>'
  button.style.cssText = 'bottom:calc(var(--bottom) + 99px);height:48px;width:48px'
  byId('hud').append(button)
  function resetMotion() {
    cameraHeight = undefined
    zoom = drop = climbFraming = 0
    resetBody(player)
  }
  function crouch() {
    const p = player
    if (p.climb || p.scramble > 0.5 || p.swim || p.air || byId('panel').open) return
    if (p.sliding || p.low) {
      p.sliding = false
      p.low = false
      return
    }
    if (p.speed > 3.8) startSlide(p)
    else p.low = true
  }
  button.onpointerdown = crouch
  window.addEventListener('keydown', (e) => {
    if (
      !e.repeat &&
      !byId('panel').open &&
      !e.metaKey &&
      !(e.ctrlKey && e.code === 'KeyC') &&
      ['KeyC', 'ControlLeft', 'ControlRight'].includes(e.code)
    )
      crouch()
  })
  function jump() {
    if (player.swim || player.climb || player.gliding) return
    player.buffer = 0.16
    spaceHeld = true
    holdTimer = 0.05
  }
  function release() {
    spaceHeld = false
  }
  function step(dt) {
    const p = player
    const damp = (v, t, k) => T.MathUtils.damp(v, t, k, dt)
    yaw += (key('ArrowRight') - key('ArrowLeft')) * dt * 1.8
    pitch = clamp(pitch + (key('ArrowUp') - key('ArrowDown')) * dt, -0.84, 0.46)
    const side = dx + key('KeyD') - key('KeyA')
    const forward = dz + key('KeyW') - key('KeyS')
    const raw = Math.hypot(side, forward)
    const amount = Math.min(1, raw)
    const fast = run || keys.has('ShiftLeft') || keys.has('ShiftRight')
    const sprint = fast && !p.low && !p.sliding && !p.climb && !p.gliding && amount > 0.25
    const walk = keys.has('KeyX') && !p.swim && !p.gliding ? (p.low ? .56 : .28) : 1
    const scale = raw > 1e-6 ? (sprint ? 1 : amount * walk) / raw : 0
    const cmd = {
      wx: (Math.cos(yaw) * side + Math.sin(yaw) * forward) * scale,
      wz: (Math.sin(yaw) * side - Math.cos(yaw) * forward) * scale,
      sprint,
      steer: clamp(side, -1, 1),
      forward: clamp(forward, -1, 1),
      hold: spaceHeld || holdTimer > 0,
    }
    holdTimer = Math.max(0, holdTimer - dt)
    const heading = p.heading
    const flying = p.gliding
    stepMotion(p, cmd, env, dt)
    if (flying) yaw += p.heading - heading
    p.boost = damp(p.boost, sprint && p.speed > 4 ? 1 : 0, 7)
    p.slide = damp(p.slide, p.sliding ? 1 : 0, 19)
    p.duck = damp(p.duck, p.low ? 1 : 0, 15)
    p.impact = p.land
    drop = 0.42 * p.slide + 0.25 * p.duck + 0.07 * p.land
    const desired = Math.max(0.33, p.y + (p.swim ? 0.65 : 1.04 - drop + 1.3 * p.wing))
    cameraHeight = cameraHeight === undefined ? desired : damp(cameraHeight, desired, p.air ? 7 : 15)
    cameraHeight = clamp(cameraHeight, desired - 0.44, desired + 0.44)
    climbFraming = damp(climbFraming, p.scramble, 6, dt)
    zoom = 6 * p.boost + 4 * p.slide
  }
  function motionCamera() {
    const available = player.gliding || canGlide(player, onLaunch() ? Math.PI / 2 : yaw, height)
    if (glide.hidden === available) glide.hidden = !available
    if (glide.classList.contains('active') !== player.gliding) {
      byId('hud').classList.toggle('flying', player.gliding)
      glide.classList.toggle('active', player.gliding)
      glide.querySelector('span').textContent = player.gliding ? 'Fold' : 'Glide'
    }
    button.classList.toggle('active', player.low || player.sliding)
    baseFov = (camera.aspect < 0.95 ? 63 : 54) + zoom
    if (Math.abs(camera.fov - baseFov) > 0.025) {
      camera.fov = baseFov
      camera.updateProjectionMatrix()
    }
  }
  function follow() {
    motionCamera()
    const portrait = innerWidth / innerHeight < 0.95
    const wing = T.MathUtils.smoothstep(player.wing, 0, 1)
    const level = waterLevel(player.x, player.z)
    const depth = player.swim ? 1 : clamp((level - player.y) / 0.8, 0, 1)
    const chase = portrait ? 3.78 : 3.08 - 0.27 * player.boost
    const range = T.MathUtils.lerp(T.MathUtils.lerp(chase, 4.12, depth), Math.max(9, 8.35 / camera.aspect), wing)
    const pivot = cameraHeight ?? player.y + 1.04
    const inWater = player.swim || player.y < level
    const orbit = pitch + Math.min(0, pitch) * 0.5 * depth
    const rise = 0.75 + wing * 1.6 - Math.sin(orbit) * range
    const back = range * Math.cos(orbit)
    const x = -Math.sin(yaw) * back,
      z = Math.cos(yaw) * back
    // In a narrow view, follow the canopy as it banks to keep both tips in frame.
    const lateral = Math.cos(yaw - player.heading) * player.bank * 0.96
    const offset = T.MathUtils.lerp(portrait ? 0.1 : 0.53, portrait ? lateral : 0, wing)
    // A submerged body needs less clearance along the camera boom.
    // Keep the lens above the waves and let the view tilt up at the waterline.
    const clearance = Math.max(0.2, 0.78 - drop)
    const padding = inWater ? Math.min(clearance, Math.max(0, pivot - level - 0.36)) : clearance
    const waterLift = inWater ? Math.max(0, level + 0.36 - pivot - rise) : 0
    let high = rise + waterLift
    let fraction = 1
    for (let i = 3; i <= 20; i++) {
      const f = i / 20
      const px = player.x + (x + Math.cos(yaw) * offset) * f
      const pz = player.z + (z + Math.sin(yaw) * offset) * f
      if (insideBuilding(px, pivot + high * f, pz)) {
        fraction = f - .05
        break
      }
      const depth = gorgeZ - pz
      if (player.y < 5 && depth > 0 && Math.abs(player.x - gorgeX) < 7 && player.z > gorgeZ - 22 &&
          (depth > 21.6 || Math.abs(px - gorgeX) > caveWidth(depth) - .5 || pivot + high * f > 4.6)) {
        fraction = f - .05
        break
      }
      const floor = Math.max(0, height(px, pz))
      high = Math.max(high, (floor + 0.25 - pivot + padding * (1 - f)) / f)
    }
    camera.position.set(
      player.x + (x + Math.cos(yaw) * offset) * fraction,
      pivot + high * fraction,
      player.z + (z + Math.sin(yaw) * offset) * fraction,
    )
    const tilt = (portrait ? .14 : .107) * (1 - climbFraming) * (1 - wing) + Math.atan2(waterLift * 0.5, back)
    camera.rotation.set(tilt - Math.atan2(high, back), -yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
  }
  travel(0)
  return {
    player,
    step,
    follow,
    travel,
    clear,
    get yaw() {
      return yaw
    },
  }
}
