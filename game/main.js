import * as T from 'three'
import { scene, camera, load, terrain, sky, uniforms } from '../src/world.js'
import { plants, rocks } from '../src/plants.js'
import { water } from '../src/water.js'
import { landscape } from './terrain.js'
import { makeHiker } from './hiker.js'
import { controls } from './controls.js'
import { setupHud } from './hud.js'
import { survey } from './trails.js'
import { shadowPass } from './light.js'
import { soundscape } from './audio.js'

const status = document.getElementById('loading')
async function play() {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  document.body.appendChild(renderer.domElement)
  const compact = matchMedia('(pointer:coarse)').matches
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
  const cover = plants(true)
  const solids = []
  rocks(solids)
  const sun = new T.DirectionalLight(0xffdeb4, 3.25)
  sun.position.set(-0.95, 0.31, 0.15)
  scene.add(sun, new T.HemisphereLight(0xd8ebff, 0x948268, 1.68))
  const hiker = makeHiker(scene)
  const castShadow = shadowPass(renderer, scene, hiker.avatar)
  const game = controls(renderer.domElement, solids)
  const route = survey(scene)
  const hud = await setupHud(game, route, asset)
  const audio = soundscape()
  const { player } = game
  const clock = new T.Clock()
  let time = 0,
    frames = 0
  const previous = new T.Vector3(Infinity, Infinity, Infinity)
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
        const next =
          fps < 26 ? Math.max(0.62, quality - 0.13) : fps > 53 ? Math.min(1, quality + 0.06) : quality
        if (next !== quality) {
          quality = next
          resize()
        }
        samples = elapsed = 0
      }
    }
    time += dt
    uniforms.clockTime.value = time
    const steps = Math.ceil(dt / 0.025)
    for (let i = 0; i < steps; i++) game.step(dt / steps, time)
    game.follow()
    ground(player)
    cover()
    const step = hiker.pose({ ...player, speed: player.gait || 0 }, time, dt)
    audio(player, time, false, step)
    const wake = Math.min(1, (player.gait || 0) / 3)
    uniforms.wake.value.set(
      player.x,
      player.y < 0.07 ? player.z : 9000,
      Math.sin(player.heading) * wake,
      -Math.cos(player.heading) * wake,
    )
    castShadow(player)
    const collected = route.tick(player, time)
    if (collected) hud.announce(collected)
    hud.paint()
    const distance = previous.distanceTo(camera.position)
    if (distance > 0.4 || (frames % 3 === 0 && distance > 0.01) || frames % 36 === 0) {
      reflect()
      previous.copy(camera.position)
    }
    renderer.render(scene, camera)
    frames++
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
