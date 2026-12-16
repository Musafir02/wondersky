import { instanceCulling } from '../src/visibility.js'
import { landmarks } from './landmarks.js'
import { eastScenery } from './east-scenery.js'
import { alpineScenery } from './alpine-scenery.js'
import * as T from 'three'
import { scene, camera, load, terrain, height, sky, uniforms } from '../src/world.js'
import { vegetationContact } from '../src/brush.js'
import { plants, rocks } from '../src/plants.js'
import { water } from '../src/water.js'
import { landscape } from './terrain.js'
import { atmosphere } from './atmosphere.js'
import { makeHiker } from './hiker.js'
import { waterLevel } from './alpine.js'
import { makeGlider } from './glider.js'
import { controls } from './controls.js'
import { setupHud } from './hud.js'
import { survey } from './trails.js'
import { groundContacts, shadowPass } from './light.js'
import { soundscape } from './audio.js'
import { makeGorge } from './gorge.js'
import { makeRegions } from './settlements.js'

const status = document.getElementById('loading')
async function play() {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  document.body.appendChild(renderer.domElement)
  const compact = matchMedia('(pointer:coarse)').matches
  const resolution = compact
    ? { floor: .62, lowerAt: 26, raiseAt: 53, step: .13 }
    : { floor: .90, lowerAt: 20, raiseAt: 30, step: .05 }
  let quality = 1,
    elapsed = 0,
    samples = 0
  function resize() {
    const budget = compact ? 1200000 : 2600000
    renderer.setPixelRatio(
      quality * Math.min(devicePixelRatio, 2, Math.sqrt(budget / (innerWidth * innerHeight))),
    )
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.fov = camera.aspect < 0.95 ? 63 : 54
    camera.updateProjectionMatrix()
  }
  resize()
  addEventListener('resize', resize)
  camera.rotation.order = 'YXZ'
  camera.layers.enable(1)
  const embedded = window.wonderskyAssets
  const asset = (name) => embedded?.[name] || '/maps/' + name
  await load(asset)
  const ground = terrain(landscape)
  sky()
  const reflect = water(renderer, true)
  const solids = []
  const brush = vegetationContact(uniforms)
  const cull = instanceCulling(scene)
  const cover = plants(true, solids, cull)
  const contacts = groundContacts()
  rocks(solids, contacts, cull)
  makeGorge(solids, cull)
  alpineScenery(solids)
  eastScenery(solids)
  const animateLandmarks = landmarks(solids, contacts)
  const shadeRegions = makeRegions(renderer, solids, compact, contacts)
  const climate = atmosphere(compact)
  const game = controls(renderer.domElement, solids)
  const hiker = await makeHiker(scene, asset('Mixamo.glb'), game.footHeight)
  const castShadow = shadowPass(renderer, scene, hiker.avatar)
  const wing = makeGlider(hiker.avatar, hiker.grip)
  const route = survey(scene)
  const hud = setupHud(game, route, climate)
  const audio = soundscape()
  const { player } = game
  const clock = new T.Clock()
  let time = 0,
    frames = 0
  const previous = new T.Vector3(Infinity, Infinity, Infinity)
  const lastLight = new T.Vector3()
  const lastSun = new T.Vector3()
  function tick() {
    requestAnimationFrame(tick)
    const dt = Math.min(clock.getDelta(), 0.12)
    if (hud.paused || document.hidden) {
      audio(player, time, true)
      return
    }
    // Leave controls and text at native resolution when the GPU is busy.
    if (frames > 12) {
      elapsed += dt
      samples++
      if (elapsed > 2) {
        const fps = samples / elapsed
        let next = quality
        if (fps < resolution.lowerAt) next = Math.max(resolution.floor, quality - resolution.step)
        if (fps > resolution.raiseAt) next = Math.min(1, quality + .06)
        if (next !== quality) {
          quality = next
          resize()
        }
        samples = elapsed = 0
      }
    }
    time += dt
    uniforms.clockTime.value = time
    animateLandmarks(time)
    const skyConditions = climate.update(time, dt, hud.hiking)
    const steps = Math.ceil(dt / 0.025)
    for (let i = 0; i < steps; i++) game.step(dt / steps, time)
    game.follow()
    brush(player, dt, height(player.x, player.z))
    ground(player)
    contacts.update(camera.position)
    cover()
    const step = hiker.pose({ ...player, speed: player.gait || 0, rain: skyConditions.rain }, time, dt)
    wing(player, time)
    audio(player, time, false, step, skyConditions)
    const wake = Math.min(1, (player.gait || 0) / 3 + (player.swim ? 0.24 : 0))
    const level = waterLevel(player.x, player.z)
    uniforms.wake.value.set(
      player.x + (player.swim ? 0.34 * Math.sin(player.heading) : 0),
      player.y < level + 0.07 ? player.z - (player.swim ? 0.34 * Math.cos(player.heading) : 0) : 9000,
      Math.sin(player.heading) * wake,
      -Math.cos(player.heading) * wake,
    )
    castShadow(player)
    shadeRegions(player)
    const collected = route.tick(player, time)
    if (collected) hud.announce(collected)
    hud.paint()
    const distance = previous.distanceTo(camera.position)
    const lightingChanged =
      lastLight.distanceToSquared(uniforms.lightTint.value) > 0.001 ||
      lastSun.distanceToSquared(uniforms.sun.value) > 0.001
    const nearWater = player.y < level + 1 && frames % 2 === 0
    if (nearWater || lightingChanged || distance > 0.4 || (frames % 3 === 0 && distance > 0.01) || frames % 36 === 0) {
      reflect()
      lastLight.copy(uniforms.lightTint.value)
      lastSun.copy(uniforms.sun.value)
      previous.copy(camera.position)
    }
    // At a wall the lens can be pulled inside the torso. Keep casting
    // shadows, but omit the body from that close-up camera pass.
    hiker.avatar.visible = Math.hypot(camera.position.x - player.x, camera.position.z - player.z) > .44
    renderer.render(scene, camera)
    hiker.avatar.visible = true
    frames++
    hud.recordFrame(frames)
  }
  document.getElementById('hud').hidden = false
  tick()
  status.remove()
}
play().catch((error) => {
  console.error(error)
  status.innerHTML = '<small>Could not load Wondersky</small><p></p>'
  status.querySelector('p').textContent = error.message
})
