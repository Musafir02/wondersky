import * as T from 'three'
import { drawBlackpine, eastLegs, forestWalk, ruinsWalk, homeWalk, beach } from './blackpine.js'
import { climb, descent, launch, lake, drawAlpine } from './alpine.js'
import { camera, height } from '../src/world.js'
import { trails, biome } from './trails.js'
import { aqueduct, drawRoads, houses, hillX, hillZ } from './regions.js'
import { gorgeX, gorgeZ, streamCenter, streamWidth, bridgeZ, lip } from './gorge-terrain.js'

const get = (id) => document.getElementById(id)
const degrees = 180 / Math.PI
function compass(ctx, yaw, bearing) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  ctx.clearRect(0, 0, 760, 100)
  ctx.textAlign = 'center'
  const origin = Math.round(yaw / 5)
  for (let j = origin - 12; j <= origin + 12; j++) {
    const x = 380 + (j * 5 - yaw) * 6.4
    const major = j % 9 === 0
    ctx.globalAlpha = Math.min(1, Math.max(0, (380 - Math.abs(x - 380)) / 96))
    ctx.fillStyle = major ? '#fff' : '#ffffffca'
    ctx.fillRect(x - 1, 48, 2, major ? 18 : j % 3 === 0 ? 13 : 7)
    if (major) {
      ctx.font = j % 18 === 0 ? 'bold 29px Arial' : '600 22px Arial'
      ctx.fillText(names[(((j / 9) % 8) + 8) % 8], x, 34)
    }
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(380, 70)
  ctx.lineTo(388, 84)
  ctx.lineTo(372, 84)
  ctx.fill()
  if (bearing != null) {
    ctx.save()
    ctx.translate(380 + T.MathUtils.clamp(bearing * 6.4, -352, 352), 55)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#ffdc8a'
    ctx.fillRect(-8, -8, 16, 16)
    ctx.restore()
  }
}

function gorgeChart(image) {
  const chart = document.createElement('canvas')
  chart.width = image.width
  chart.height = image.height
  const ctx = chart.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const scale = chart.width / 2048
  const left = (gorgeX + 1024) * scale, top = (gorgeZ + 1024) * scale
  ctx.setTransform(scale, 0, 0, scale, left, top)
  for (let z = -108; z <= 110; z += 2) {
    for (let x = -106; x < 146; x += 2) {
      const a = x + gorgeX, b = z + gorgeZ
      const h = height(a, b)
      const water = h <= 0 || (z < 0 && z > -46 && Math.abs(x - streamCenter(z)) < streamWidth(z) + 2 && h < lip)
      const slope = height(a + 1, b + 1) - height(a - 1, b - 1)
      const shade = T.MathUtils.clamp(113 + slope * 11, 62, 177)
      ctx.fillStyle = water ? '#316a7a' : `rgb(${shade},${shade + 7},${shade - 10})`
      ctx.globalAlpha = water ? .97 : .8 * T.MathUtils.smoothstep(h, 10, 39)
      ctx.fillRect(x, z, 2.5, 2.5)
    }
  }
  ctx.globalAlpha = .88
  ctx.fillStyle = '#e5d2a2'
  ctx.fillRect(-43, bridgeZ - 2, 34, 4)
  ctx.fillRect(9, bridgeZ - 2, 34, 4)
  ctx.fillStyle = '#b5e6ea'
  ctx.fillRect(-9, 0, 18, 11)
  ctx.setTransform(scale, 0, 0, scale, 1024 * scale, 1024 * scale)
  ctx.strokeStyle = '#b6a07b'
  ctx.lineWidth = 4
  for (const r of [32, 47, 62, 77]) {
    ctx.beginPath()
    ctx.ellipse(hillX, hillZ, r, r / 1.15, 0, .15, Math.PI * 2 - .15)
    ctx.stroke()
  }
  ctx.strokeStyle = '#f7da9e'
  drawRoads(ctx)
  ctx.fillStyle = '#623e25'
  for (const [x, z, w, d] of houses) ctx.fillRect(x - w / 2, z - d / 2, w, d)
  ctx.fillRect(aqueduct.x - 2, aqueduct.z - aqueduct.halfWidth, aqueduct.end - aqueduct.x + 2, aqueduct.halfWidth * 2)
  ctx.fillStyle = '#42bfc4'
  ctx.beginPath()
  ctx.ellipse(lake.x, lake.z, lake.rx, lake.rz, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffe5a1'
  ctx.lineWidth = 5
  drawAlpine(ctx)
  ctx.setLineDash([12, 9])
  ctx.strokeStyle = '#ff942d'
  ctx.beginPath()
  ctx.moveTo(launch[0], launch[1])
  ctx.lineTo(descent[0][0], descent[0][1])
  ctx.stroke()
  ctx.setLineDash([])
  drawBlackpine(ctx)
  return chart
}

export async function setupHud(controls, survey, asset, climate) {
  const image = new Image()
  image.src = asset('chart.webp')
  await image.decode()
  const chart = gorgeChart(image)
  const mini = get('mini').querySelector('canvas').getContext('2d')
  const arrow = get('mini').querySelector('i')
  const compassCtx = get('compass').getContext('2d')
  const panel = get('panel')
  const meter = get('fps')
  const reading = meter.querySelector('b')
  const showFps = get('showFps')
  const fpsKey = 'wondersky.showFps'
  let sampleStart = null, firstFrame = 0
  function resetMeter() {
    sampleStart = null
    reading.textContent = '–'
  }
  function recordFrame(frame) {
    if (meter.hidden) return
    const now = performance.now()
    if (sampleStart !== null) {
      const elapsed = now - sampleStart
      if (elapsed < 500) return
      reading.textContent = Math.round((frame - firstFrame) * 1000 / elapsed)
    }
    sampleStart = now
    firstFrame = frame
  }
  try {
    showFps.checked = localStorage.getItem(fpsKey) !== 'false'
  } catch {}
  meter.hidden = !showFps.checked
  showFps.onchange = () => {
    meter.hidden = !showFps.checked
    resetMeter()
    try {
      localStorage.setItem(fpsKey, String(showFps.checked))
    } catch {}
  }
  document.addEventListener('visibilitychange', resetMeter)
  const atlas = get('atlas')
  const player = controls.player
  const marker = get('marker')
  const pin = new T.Vector3()
  let selected = 0,
    toastTimer,
    paused = false
  const map = get('chart')
  map.style.backgroundImage = `url("${chart.toDataURL('image/webp', .92)}")`
  const playerPin = document.createElement('span')
  map.append(playerPin)
  const mapButtons = [],
    listButtons = []
  const offsets = [
    [1, 16],
    [-11, -2],
    [18, -3],
    [-13, 7],
    [0, 0],
    [0, 9],
    [0, -13],
    [-4, -14],
    [-15, -11],
    [0, 0],
    [4, -6],
    [4, 6],
  ]
  function position(el, point) {
    el.style.left = ((point.x + 1024) * 100) / 2048 + '%'
    el.style.top = ((point.z + 1024) * 100) / 1536 + '%'
  }
  const meters = (point) => Math.round(Math.hypot(point.x - player.x, point.z - player.z))
  trails.forEach((point, i) => {
    const button = document.createElement('button')
    position(button, point)
    const [dx, dy] = offsets[i]
    button.style.marginLeft = dx + 'px'
    button.style.marginTop = dy + 'px'
    button.textContent = i + 1
    button.title = point.name
    map.append(button)
    mapButtons.push(button)
    const row = document.createElement('button')
    get('locations').append(row)
    listButtons.push(row)
    row.onclick = button.onclick = () => choose(i)
  })
  function choose(i) {
    selected = i
    const p = trails[i]
    get('summary').textContent = `${meters(p)} m · ${p.note}`
    get('track').textContent = survey.visited.has(i) ? 'Surveyed ✓' : 'Track flag'
    get('track').disabled = survey.visited.has(i)
    get('track').style.opacity = survey.visited.has(i) ? 0.55 : 1
    trails.forEach((t, j) => {
      mapButtons[j].classList.toggle('selected', j === i)
      listButtons[j].classList.toggle('selected', j === i)
      listButtons[j].innerHTML = `<b>${survey.visited.has(j) ? '✓' : j + 1}</b>${t.name}`
    })
  }
  let leg = null
  let waypoint = 0
  const loop = get('loop')
  const blackpine = get('blackpine')
  function beginLoop(firstLeg) {
    climate.startHike()
    controls.travel(7, [firstLeg[0][0], firstLeg[0][1], Math.PI / 2])
    leg = firstLeg
    waypoint = 1
    refresh()
    close()
  }
  loop.onclick = () => beginLoop(climb)
  blackpine.onclick = () => beginLoop(forestWalk)

  function eastGuide() {
    // Each leg ends at a required on-foot stop. Shortcuts can skip trail
    // markers within a leg, but never the temple or island flag.
    for (let i = waypoint + 1; i < leg.length; i++) {
      const [x,z] = leg[i]
      if (Math.hypot(player.x-x,player.z-z) < 7) waypoint = i
    }
    const [a,b] = leg[waypoint]
    const last = waypoint === leg.length - 1
    const distance = Math.hypot(player.x-a, player.z-b)
    if (distance < (last ? 4.2 : 5) && (player.grounded || (!last && player.swim))) {
      if (!last) waypoint++
      else if (leg === homeWalk) {
        leg = null
        refresh()
        notify('Blackpine loop complete', 'Back in Starter Valley')
        return trails[survey.active]
      } else {
        leg = leg === forestWalk ? ruinsWalk : homeWalk
        waypoint = 1
      }
    }
    const [x,z,y] = leg[waypoint]
    if (leg === forestWalk) {
      objective('Red posts', x < 220 ? 'Find the trestle' : x <= 300 ? 'Cross the trestle' : 'Reach the temple flag')
    } else if (leg === ruinsWalk) {
      if (z <= beach[1]) objective('Red posts', 'Descend to the inlet')
      else if (player.z < 242 || player.swim) objective('Flooded Ruins', 'Swim under the arches')
      else objective('Bell tower', 'Reach the island flag')
    } else {
      objective('Gold posts', x >= 188 ? 'Cross the causeway' : 'Return to Starter Valley')
    }
    return {x,z,y}
  }
  function guide() {
    if (!leg) return trails[survey.active]
    if (eastLegs.includes(leg)) return eastGuide()
    // Rejoin the marked path after cutting a switchback or missing a post.
    if (leg === climb || waypoint > 0) {
      for (let i = waypoint + 1; i < leg.length; i++) {
        const [x, z] = leg[i]
        if (Math.hypot(x - player.x, z - player.z) < 7) waypoint = i
      }
    }
    const [a, b] = leg[waypoint]
    const distance = Math.hypot(player.x - a, player.z - b)
    const last = waypoint === leg.length - 1
    const takeoff = leg === climb && last
    const landing = leg === descent && waypoint === 0
    if (takeoff && (player.gliding || player.x > a + 3)) {
      leg = descent
      waypoint = 0
    } else if (!takeoff && distance < (landing ? 4.2 : last ? 4 : 5) && player.grounded) {
      if (last) {
        leg = null
        refresh()
        notify('Icefall loop complete', 'Back in Starter Valley')
        return trails[survey.active]
      }
      waypoint++
    }
    const [x, z] = leg[waypoint]
    if (leg === descent) {
      if (waypoint) objective('Teal trail', 'Return to Starter Valley')
      else if (player.gliding) objective('Release to glide straight', 'Land by the cabin')
      else objective('Glacial Basin', 'Reach the cabin flag')
    } else if (waypoint < climb.length - 1) {
      objective('Amber trail', 'Hike to Icefall Pass')
    } else if (Math.hypot(x - player.x, z - player.z) < 4) {
      objective('Launch here', 'Glide to the cabin')
      return trails[9]
    } else {
      objective('Amber trail', 'Reach the launch poles')
    }
    return { x, z }
  }
  function objective(hint, label) {
    if (get('name').textContent !== label) get('name').textContent = label
    if (get('count').textContent !== hint) get('count').textContent = hint
  }
  function refresh() {
    const total = survey.visited.size
    get('visited').textContent = `${total} of ${trails.length} flags surveyed`
    get('count').textContent = `Survey flags  ·  ${total} / ${trails.length}`
    get('name').textContent =
      survey.active === -1 ? 'Valley surveyed' : `Reach ${trails[survey.active].name}`
    get('segments').innerHTML = trails
      .map((p, i) => (i < total ? '<b class="done"></b>' : '<b></b>'))
      .join('')
  }
  let pauseOnUnlock = false
  function open(showMap) {
    loop.textContent = leg === climb || leg === descent ? 'Restart Icefall loop' : 'Start Icefall loop'
    blackpine.textContent = eastLegs.includes(leg) ? 'Restart Blackpine loop' : 'Start Blackpine loop'
    climate.showTime()
    controls.clear()
    paused = true
    resetMeter()
    pauseOnUnlock = false
    if (document.pointerLockElement) document.exitPointerLock()
    atlas.hidden = !showMap
    get('pauseView').hidden = showMap
    const finished = survey.visited.size === trails.length
    get('pauseTitle').textContent = finished ? 'Valley surveyed' : 'Paused'
    get('reset').textContent = finished ? 'Start a new survey' : 'Return to riverbank'
    get('help').textContent = finished
      ? 'You found all flags. Keep exploring or reset the survey.'
      : 'Visit the flags in any order. Click or swipe to look. Move with WASD or the stick. Hold X to walk or sneak. Hold Shift or tap the sprint button to sprint. C crouches or slides. Hold jump to leap higher. Move uphill to climb and jump to pull over ledges. Walk into deep water to swim.'
    get('help').textContent += ' Start the Icefall loop from the trail map. Follow amber posts to the launch deck. Press G or tap Glide, then release movement to coast to the cabin. Follow teal posts home. On the Blackpine loop, follow red posts to the temple, swim through the arches and follow gold posts home.'
    if (showMap) {
      position(playerPin, player)
      const eastTarget = [10,11,7][eastLegs.indexOf(leg)]
      choose(eastTarget !== undefined ? eastTarget : leg === climb ? 4 : leg === descent ? (waypoint ? 7 : 9) : Math.max(0, survey.active))
    }
    if (!panel.open) panel.showModal()
    panel.scrollTop = 0
  }
  function close() {
    panel.close()
    paused = false
    controls.clear()
    document.activeElement?.blur()
  }
  get('close').onclick = get('resume').onclick = close
  // Escape may only dispatch pointerlockchange. Ignore a delayed unlock
  // from opening the map, even if the player has already closed it.
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) {
      if (paused) document.exitPointerLock()
      else pauseOnUnlock = true
    } else if (pauseOnUnlock) open(false)
  })
  panel.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  get('map').onclick = get('openAtlas').onclick = get('objective').onclick = () => open(true)
  get('pause').onclick = () => open(false)
  get('track').onclick = () => {
    leg = null
    survey.track(selected)
    refresh()
    close()
  }
  get('travel').onclick = () => {
    leg = null
    controls.travel(selected)
    if (!survey.visited.has(selected)) survey.track(selected)
    refresh()
    close()
  }
  get('reset').onclick = () => {
    if (survey.visited.size === trails.length) survey.restart()
    leg = null
    controls.travel(0)
    refresh()
    close()
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.target.tagName === 'SELECT') return
    if (e.code === 'KeyM') paused ? close() : open(true)
    if (e.code === 'Escape' && !paused) {
      e.preventDefault()
      open(false)
    }
    if (e.code === 'KeyV') get('sound').click()
    if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) showFps.click()
  })
  function announce(p) {
    refresh()
    const end = survey.visited.size === trails.length
    notify(end ? 'All flags found' : 'Flag surveyed', end ? 'Wondersky complete' : p.name)
  }
  function notify(title, message) {
    const toast = get('toast')
    toast.innerHTML = `<small>${title}</small>${message}`
    toast.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3400)
  }
  const stamina = get('stamina')
  const fill = stamina.querySelector('i')
  const percent = stamina.querySelector('b')
  const label = stamina.querySelector('span')
  let hanging = false
  function paintStamina() {
    const caught = Boolean(player.climb?.hanging)
    if (caught !== hanging) {
      hanging = caught
      get('jumpLabel').textContent = hanging ? 'Pull up' : 'Jump'
      get('slideLabel').textContent = hanging ? 'Drop' : 'Slide'
      get('jump').setAttribute('aria-label', hanging ? 'Pull up' : 'Jump')
      get('slide').setAttribute('aria-label', hanging ? 'Drop' : 'Slide or crouch')
      get('hud').classList.toggle('hanging', hanging)
    }
    stamina.hidden = player.stamina === 1 && !caught
    if (stamina.hidden) return
    const value = Math.ceil(player.stamina * 100)
    const text = caught ? 'Grip' : player.exhausted ? 'Resting' : 'Stamina'
    if (label.textContent !== text) label.textContent = text
    if (percent.textContent !== value + '%') percent.textContent = value + '%'
    fill.style.transform = 'scaleX(' + player.stamina + ')'
    stamina.classList.toggle('low', player.stamina < .25 || player.exhausted)
  }
  function paint() {
    paintStamina()
    const p = guide()
    const yaw = controls.yaw
    if (get('biome').textContent !== biome(player)) get('biome').textContent = biome(player)
    let bearing = null
    marker.hidden = true
    if (p) {
      const angle = Math.atan2(p.x - player.x, player.z - p.z) - yaw
      bearing = Math.atan2(Math.sin(angle), Math.cos(angle)) * degrees
      const base = p.y ?? Math.max(0, height(p.x,p.z))
      pin.set(p.x, base + 3.8, p.z).project(camera)
      if (pin.z < 1 && pin.z > 0 && Math.abs(pin.x) < 0.86 && pin.y < 0.55 && pin.y > -0.58) {
        marker.hidden = false
        marker.style.left = (1 + pin.x) * 50 + '%'
        const overHiker = Math.abs(pin.x) * innerWidth < 0.19 * innerHeight
        let top = (1 - (overHiker ? Math.max(0.025, pin.y) : pin.y)) * 0.5 * innerHeight
        // A flag below the wing can pass behind the objective on tall screens.
        if (player.gliding && camera.aspect < 1 && pin.x < 0 && pin.y < 0) {
          top = Math.min(top, get('objective').getBoundingClientRect().top - 5)
        }
        marker.style.top = top + 'px'
        get('distance').textContent = meters(p) + ' m'
      }
    }
    compass(compassCtx, yaw * degrees, bearing)
    if (!get('mini').offsetWidth) return
    const factor = 1.22
    mini.fillStyle = '#26444a'
    mini.fillRect(0, 0, 264, 264)
    mini.drawImage(
      chart,
      132 - (player.x + 1024) * factor,
      132 - (player.z + 1024) * factor,
      2048 * factor,
      1536 * factor,
    )
    mini.fillStyle = '#0e232a4a'
    mini.fillRect(0, 0, 264, 264)
    const points = leg ? [p] : trails
    points.forEach((t, i) => {
      const dx = t.x - player.x,
        dz = t.z - player.z
      if (!leg && i !== survey.active && Math.hypot(dx, dz) > 95) return
      const k = Math.min(factor, 112 / Math.max(0.01, Math.hypot(dx, dz)))
      mini.save()
      mini.translate(132 + dx * k, 132 + dz * k)
      mini.rotate(Math.PI / 4)
      mini.fillStyle = leg || i === survey.active ? '#ffda75' : survey.visited.has(i) ? '#76d9ad' : '#fff9'
      mini.strokeStyle = '#23312c'
      mini.lineWidth = 3
      mini.fillRect(-8, -8, 16, 16)
      mini.strokeRect(-8, -8, 16, 16)
      mini.restore()
    })
    arrow.style.transform = `rotate(${yaw}rad)`
  }
  refresh()
  const start = new URLSearchParams(location.search).get('loop')
  if (start === '1') beginLoop(climb)
  if (start === '2') beginLoop(forestWalk)
  return {
    get hiking() { return leg !== null },
    recordFrame,
    paint,
    announce,
    get paused() {
      return paused
    },
  }
}
