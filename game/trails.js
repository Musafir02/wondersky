import { temple, belfry, beach, inForest, inRuins } from './blackpine.js'
import { descent, inBasin } from './alpine.js'
import * as T from 'three'
import { height } from '../src/world.js'
import { gorgeX, gorgeZ, inGorge } from './gorge-terrain.js'
import { aqueduct, hillX, hillZ } from './regions.js'

export const trails = [
  {
    name: 'Willow Bend',
    zone: 'River valley',
    x: -12,
    z: 57,
    entry: [-12.2, 104, 0.068],
    note: 'Follow the grassy west bank upstream to the bend.',
  },
  {
    name: 'Elk Meadow',
    zone: 'Grasslands',
    x: -144,
    z: 15,
    entry: [-96, 69, -0.73],
    note: 'Find the flag in the open grass west of the river.',
  },
  {
    name: 'Cedar Hollow',
    zone: 'Fir forest',
    x: 58,
    z: 51,
    entry: [61, 92, -0.11],
    note: 'Follow the clearing through the eastern stand of firs.',
  },
  {
    name: 'Granite Rise',
    zone: 'Rocky ridges',
    x: -316,
    z: 90,
    entry: [-270, 127, -0.85],
    note: 'Follow the shoulder above the meadow toward the western mountains.',
  },
  {
    name: 'Icefall Pass',
    zone: 'Snow range',
    x: 439,
    z: -664,
    entry: [483, -631, -0.94],
    pitch: -.12,
    note: 'From the flag, follow amber posts east to the launch poles above Glacial Basin.',
  },
  {
    name: 'Saltwind Point',
    zone: 'Coast',
    x: -71,
    z: 248,
    entry: [-99, 238, 2.46],
    pitch: -.026,
    note: 'Head southeast to the bluff where the river meets the sea.',
  },
  {
    name: 'Waterfall Gorge',
    zone: 'Waterfall Gorge',
    x: gorgeX - 18,
    z: gorgeZ + 54,
    entry: [gorgeX - 7, gorgeZ + 80, .08],
    pitch: .205,
    note: 'Descend the west bank to the broken bridge. Look for a ledge behind the falls.',
  },
  {
    name: 'Starter Valley',
    zone: 'Starter Valley',
    x: -38,
    z: 56,
    entry: [23, 56, -Math.PI / 2],
    pitch: -.035,
    note: 'Cross the stone bridge west to the timber lodges. Take the meadow path beyond the square for the highlands.',
  },
  {
    name: 'Ancient Highlands',
    zone: 'Ancient Highlands',
    x: hillX + 11,
    z: hillZ,
    entry: [-212, hillZ, -Math.PI / 2],
    pitch: .46,
    note: 'Climb the main stairs to the abbey or turn right at the gap in the railing to cross the aqueduct.',
  },
  {
    name: 'Glacial Basin',
    zone: 'Glacial Basin',
    mustLand: true,
    x: descent[0][0],
    z: descent[0][1],
    entry: [756, -664, Math.PI / 2],
    pitch: -.03,
    note: 'Survey the flag by the timber cabin. Follow teal posts south to Starter Valley.',
  },
  {
    name: 'Blackpine Forest',
    zone: 'Blackpine Forest',
    mustLand: true,
    x: temple[0], z: temple[1],
    entry: [306, 82, Math.PI / 2],
    pitch: .39,
    note: 'Climb the steps beyond the trestle to the temple flag. Take the south trail to the inlet.',
  },
  {
    name: 'Flooded Ruins',
    zone: 'Flooded Ruins',
    mustLand: true,
    x: belfry[0], z: belfry[1],
    entry: [beach[0], beach[1], Math.PI],
    pitch: .09,
    note: 'Swim south under the arches. Reach the island flag by the bell tower, then walk west across the causeway.',
  },
]
const key = 'alder.survey.1'
function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    if (data && Array.isArray(data.visited)) return data
  } catch {}
  return { visited: [], active: 0 }
}
export function survey(scene) {
  const saved = loadProgress()
  const visited = new Set(saved.visited.filter((i) => trails[i]))
  let active =
    trails[saved.active] && !visited.has(saved.active)
      ? saved.active
      : trails.findIndex((_, i) => !visited.has(i))
  const poles = []
  const bounds = trails.map(point => new T.Sphere(new T.Vector3(point.x, height(point.x, point.z) + 1.5, point.z), 2.3))
  const wood = new T.MeshStandardMaterial({ color: 0x715033 })
  const ivory = new T.MeshStandardMaterial({ color: 0xf9e9bb })
  function makePole(point, i) {
    const pole = new T.Group()
    pole.position.set(point.x, height(point.x, point.z) - 0.32, point.z)
    const stick = new T.Mesh(new T.CylinderGeometry(0.033, 0.075, 3.68, 10), wood)
    stick.position.y = 1.84
    pole.add(stick)
    const stripe = new T.Mesh(new T.CylinderGeometry(0.067, 0.069, 0.14, 12), ivory)
    stripe.position.y = 1.68
    pole.add(stripe)
    const flag = new T.Mesh(
      new T.PlaneGeometry(1.04, 0.57, 12, 2),
      new T.MeshStandardMaterial({ color: visited.has(i) ? 0x55aba0 : 0xff721e, side: T.DoubleSide }),
    )
    flag.position.set(0.52, 3.31, 0)
    if (point.zone === 'Glacial Basin' || point.zone === 'Blackpine Forest') pole.rotation.y = -Math.PI / 2
    pole.add(flag)
    scene.add(pole)
    return flag
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ visited: [...visited], active }))
    } catch {}
  }
  function tick(player, time, view, eye) {
    const collected = []
    trails.forEach((point, i) => {
      const distance = eye ? bounds[i].center.distanceToSquared(eye) : Infinity
      const visible = distance < 900 ** 2 && view.intersectsSphere(bounds[i])
      if (visible) poles[i] ??= makePole(point, i)
      if (poles[i]) {
        poles[i].parent.visible = visible
        poles[i].parent.children[1].visible = distance < 120 ** 2
      }
      if (visible && distance < 180 ** 2) wave(poles[i], time, i)
      if (point.mustLand && !player.grounded) return
      if (visited.has(i) || player.lift > 4.2 || Math.hypot(point.x - player.x, point.z - player.z) > 4.2) return
      visited.add(i)
      collected.push(point)
      poles[i]?.material.color.setHex(0x55aba0)
    })
    function wave(flag, time, i) {
      const vertices = flag.geometry.attributes.position
      for (let k = 0; k < vertices.count; k++) {
        const offset = vertices.getX(k) + 0.52
        vertices.setZ(k, offset * 0.14 * Math.sin(offset * 7 - time * 4 + i))
      }
      vertices.needsUpdate = true
    }
    if (collected.length) {
      if (visited.has(active)) active = trails.findIndex((_, i) => !visited.has(i))
      save()
      return collected[0]
    }
  }
  return {
    tick,
    visited,
    get active() {
      return active
    },
    track(i) {
      active = i
      save()
    },
    restart() {
      visited.clear()
      poles.forEach((flag) => flag.material.color.setHex(0xff721e))
      active = 0
      save()
    },
  }
}
export function biome(p) {
  if (inRuins(p.x,p.z)) return 'Flooded Ruins'
  if (inForest(p.x,p.z)) return 'Blackpine Forest'
  if (inBasin(p.x, p.z)) return 'Glacial Basin'
  if (inGorge(p.x, p.z)) return 'Waterfall Gorge'
  if (p.x >= aqueduct.x && p.x <= aqueduct.end && Math.abs(p.z - aqueduct.z) <= aqueduct.halfWidth) return 'Ancient Highlands'
  if (p.x > -6 && p.x < 51 && Math.abs(p.z - 56) < 2.4 && p.y > 1) return 'Starter Valley'
  if (Math.hypot(p.x - hillX, (p.z - hillZ) * 1.18) < 103) return 'Ancient Highlands'
  if (p.x > -85 && p.x < -17 && p.z > 5 && p.z < 97) return 'Starter Valley'
  if (p.y > 158) return 'Snow range'
  if (p.z > 252 || (p.z > 190 && p.y < 11)) return 'Coast'
  if (p.y > 35) return 'Rocky ridges'
  if (!p.swim && p.x >= 48 && p.x <= 77 && p.z > 33 && p.z < 110) return 'Fir forest'
  if (p.swim || Math.abs(p.x - 25 * Math.sin(p.z / 65) - 7 * Math.sin(p.z / 22)) < 37)
    return 'River valley'
  if (p.x > 35 || p.z < -65 || p.x < -198) return 'Fir forest'
  return 'Grasslands'
}
