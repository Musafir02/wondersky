import * as T from 'three'
import { forest, height, camera } from '../src/world.js'
import { clamp } from '../src/core.js'
import { trails } from './trails.js'
import { createMotion, resetBody, stepMotion, startSlide } from './physics.js'

const byId = (id) => document.getElementById(id)
export function controls(canvas, obstacles) {
  const cells = new Map()
  function add(item) {
    const key = Math.floor(item.x / 8) * 512 + Math.floor(item.z / 8)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(item)
  }
  for (let i = 0; i < forest.length; i += 4) {
    const x = forest[i],
      z = forest[i + 1],
      h = forest[i + 2]
    if (h > 4) add({ x, z, r: h * 0.012, top: height(x, z) + h })
  }
  obstacles.forEach(add)
  const keys = new Set()
  const player = createMotion()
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
  function travel(i) {
    const [x, z, angle] = trails[i].entry
    Object.assign(player, { x, z, heading: angle, y: height(x, z) })
    resetMotion()
    yaw = angle
    pitch = i === 4 ? -0.12 : i === 5 ? -0.08 : 0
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
  function resolve(x, z, y) {
    const a = Math.floor(x / 8),
      b = Math.floor(z / 8)
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++) {
        const cell = cells.get(i * 512 + j)
        if (!cell) continue
        for (const o of cell) {
          if (o.top < y + 0.24) continue
          const distance = Math.hypot(x - o.x, z - o.z)
          const r = o.r + 0.215
          if (distance < r && distance > 0.0001) {
            x = o.x + ((x - o.x) * r) / distance
            z = o.z + ((z - o.z) * r) / distance
          }
        }
      }
    return [clamp(x, -977, 977), clamp(z, -978, 483)]
  }
  const env = { height, resolve }
  const key = (code) => Number(keys.has(code))

  let energy = 1,
    rest = 0,
    tired = false
  let climbFraming = 0,
    zoom = 0,
    drop = 0,
    baseFov = 0,
    cameraHeight
  const bar = document.createElement('div')
  bar.style.cssText =
    'position:absolute;left:50%;bottom:calc(var(--bottom) + 43px);width:min(26vw,180px);height:5px;background:#10202790;border-radius:6px;overflow:hidden;transform:translateX(-50%);opacity:0;transition:opacity .2s'
  bar.id = 'energy'
  bar.innerHTML = '<div style="height:100%;transform-origin:left"></div>'
  const button = document.createElement('button')
  button.className = 'touch'
  button.setAttribute('aria-label', 'Slide or crouch')
  button.id = 'slide'
  button.innerHTML =
    '<svg viewBox="0 0 24 24"><circle cx="6" cy="5" r="2"/><path d="m7 9 5 8 4-5 5 5M2 16l5-7 7 1M2 21h19"/></svg>'
  button.style.cssText = 'bottom:calc(var(--bottom) + 99px);height:48px;width:48px'
  byId('hud').append(bar, button)
  const help = byId('controls')
  help.insertAdjacentHTML('beforeend', '<span><kbd>C</kbd> Slide</span>')
  function resetMotion() {
    cameraHeight = undefined
    energy = 1
    rest = zoom = drop = climbFraming = 0
    tired = false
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
    if (player.swim || player.climb) return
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
    const sprint = fast && !tired && !p.low && !p.sliding && !p.climb && amount > 0.25
    const scale = raw > 1e-6 ? (sprint ? 1 : amount) / raw : 0
    const cmd = {
      wx: (Math.cos(yaw) * side + Math.sin(yaw) * forward) * scale,
      wz: (Math.sin(yaw) * side - Math.cos(yaw) * forward) * scale,
      sprint,
      hold: spaceHeld || holdTimer > 0,
    }
    holdTimer = Math.max(0, holdTimer - dt)
    stepMotion(p, cmd, env, dt)
    if (sprint && (p.gait > 2.6 || (p.scramble > 0.5 && p.surfaceSpeed > 0.5)) && !p.air) {
      energy = Math.max(0, energy - dt / 5.5)
      rest = 1
      if (!energy) tired = true
    } else if (rest > 0) rest -= dt
    else energy = Math.min(1, energy + dt / 3.8)
    if (energy > 0.4) tired = false
    p.boost = damp(p.boost, sprint && p.speed > 4 ? 1 : 0, 7)
    p.slide = damp(p.slide, p.sliding ? 1 : 0, 19)
    p.duck = damp(p.duck, p.low ? 1 : 0, 15)
    p.impact = p.land
    p.stamina = energy
    drop = 0.42 * p.slide + 0.25 * p.duck + 0.07 * p.land
    const desired = p.swim ? Math.max(0.33, p.y + 0.65) : Math.max(0.33, p.y + 1.04 - drop)
    cameraHeight = cameraHeight === undefined ? desired : damp(cameraHeight, desired, p.air ? 7 : 15)
    cameraHeight = clamp(cameraHeight, desired - 0.44, desired + 0.44)
    climbFraming = damp(climbFraming, p.scramble, 6, dt)
    zoom = 6 * p.boost + 4 * p.slide
  }
  function motionCamera() {
    bar.style.opacity = energy < 0.999 ? '1' : '0'
    bar.firstChild.style.transform = 'scaleX(' + energy + ')'
    bar.firstChild.style.background = tired ? '#ff9968' : '#ffe3a0'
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
    const range = portrait ? 4.05 : 4.12
    const pivot = cameraHeight ?? player.y + 1.04
    const rise = 0.75 - Math.sin(pitch) * range
    const back = range * Math.cos(pitch)
    const x = -Math.sin(yaw) * back,
      z = Math.cos(yaw) * back
    const offset = portrait ? 0.1 : 0.53
    let high = rise
    for (let i = 3; i <= 20; i++) {
      const f = i / 20
      const floor = Math.max(
        0,
        height(player.x + (x + Math.cos(yaw) * offset) * f, player.z + (z + Math.sin(yaw) * offset) * f),
      )
      high = Math.max(high, (floor + 0.25 - pivot + Math.max(0.2, 0.78 - drop) * (1 - f)) / f)
    }
    camera.position.set(
      player.x + x + Math.cos(yaw) * offset,
      pivot + high,
      player.z + z + Math.sin(yaw) * offset,
    )
    camera.rotation.set(0.155 * (1 - climbFraming) - Math.atan2(high, back), -yaw, 0, 'YXZ')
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
