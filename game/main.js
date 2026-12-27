import { graphics } from './quality.js'
import { reflectionCache } from './pass-cache.js'
import { chunkStream } from '../src/chunks.js'
import { instanceCulling, streamMeshes } from '../src/visibility.js'
import { landmarks } from './landmarks.js'
import { eastScenery } from './east-scenery.js'
import { alpineScenery } from './alpine-scenery.js'
import * as T from 'three'
import { scene, camera, load, terrain, height, heightField, sky, uniforms } from '../src/world.js'
import { vegetationContact } from '../src/brush.js'
import { plants, rocks } from '../src/plants.js'
import { water } from '../src/water.js'
import { landscape, ridgeOcclusion } from './terrain.js'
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
  const options = graphics()
  const renderer = new T.WebGLRenderer({ antialias: options.antialias, powerPreference: 'high-performance' })
  document.body.appendChild(renderer.domElement)
  const compact = matchMedia('(pointer:coarse)').matches
  const display = options.configure(renderer)
  function resize() {
    display.resize()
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
  const reflect = reflectionCache(water(renderer, true), camera, uniforms)
  const solids = []
  const brush = vegetationContact(uniforms)
  const ridges = ridgeOcclusion(height)
  let hidden
  const cull = instanceCulling(scene, view => view === camera ? hidden : null)
  const cover = plants(true, solids, cull)
  const chunks = chunkStream(heightField, uniforms)
  const contacts = groundContacts()
  rocks(solids, contacts, cull)
  makeGorge(solids, cull)
  alpineScenery(solids)
  eastScenery(solids)
  const animateLandmarks = landmarks(solids, contacts)
  const shadeRegions = makeRegions(renderer, solids, compact, contacts)
  cull.buildings()
  const climate = atmosphere(compact)
  const game = controls(renderer.domElement, solids)
  const hiker = await makeHiker(scene, asset('Mixamo.glb'), game.footHeight)
  const castShadow = shadowPass(renderer, scene, hiker.avatar)
  const wing = makeGlider(hiker.avatar, hiker.grip)
  const route = survey(scene)
  const hud = setupHud(game, route, climate)
  const audio = soundscape()
  const { player } = game
  const view = new T.Frustum()
  const projection = new T.Matrix4()
  const clock = new T.Clock()
  let time = 0,
    frames = 0
  function tick() {
    requestAnimationFrame(tick)
    const dt = Math.min(clock.getDelta(), 0.12)
    if (hud.paused || document.hidden) {
      display.sample(0)
      audio(player, time, true)
      return
    }
    display.sample(performance.now())
    time += dt
    uniforms.clockTime.value = time
    animateLandmarks(time)
    const skyConditions = climate.update(time, dt, hud.hiking)
    const steps = Math.ceil(dt / 0.025)
    for (let i = 0; i < steps; i++) game.step(dt / steps, time)
    game.follow()
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    brush(player, dt, height(player.x, player.z))
    contacts.update(camera.position)
    hidden = ridges(camera, player)
    ground(player, chunks, { camera, hidden, view })
    const movedCell = cover(hidden, chunks)
    chunks.dispatch()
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
    shadeRegions(player, streamMeshes(scene, view))
    const collected = route.tick(player, time, view, camera.position)
    if (collected) hud.announce(collected)
    hud.paint()
    reflect(frames, player.y < level + 1, movedCell)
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
