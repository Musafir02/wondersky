import { clamp, lerp } from '../src/core.js'

// These viewpoints don't advance the twelve-flag survey.
export const mill = {
  name: 'Clover Mill', x: -26, z: -5, icon: '✣',
  entry: [-39, 27, .385], pitch: .46,
  note: 'Follow the turning sails north of the village chalets.',
}
export const garden = {
  name: 'Sun Garden', x: -148, z: 44, icon: '☀',
  entry: [-127, 58, -.98], pitch: .12,
  note: 'Walk through the wildflowers to the sun wheel west of the river.',
}
export const beacon = {
  name: 'Tidewatch', x: -39, z: 343, icon: '♜',
  entry: [-59, 313, 2.55], pitch: .46,
  note: 'Explore the lighthouse island off Saltwind Point.',
}
export const sights = [mill, garden, beacon]

export function clearSight(x, z) {
  return Math.hypot(x - mill.x, z - mill.z) < 12 ||
    Math.hypot(x - garden.x, z - garden.z) < 15 ||
    Math.hypot(x - beacon.x, z - beacon.z) < 14
}

export function shapeSights(field) {
  for (const site of sights) {
    const center = (site.z + 1024) * 2049 + site.x + 1024
    const radius = site === beacon ? 90 : 14
    const level = field[center] / 64
    for (let v = -radius; v <= radius; v++) {
      for (let u = -radius; u <= radius; u++) {
        const i = center + u + v * 2049
        const original = field[i] / 64
        let y
        if (site === beacon) {
          const angle = Math.atan2(v, u)
          const r = Math.hypot(u, v * .78) + 2.5 * Math.sin(angle * 5) + 1.6 * Math.sin(angle * 8)
          const shore = 6.4 - .009 * Math.max(0, r - 13) ** 2
          y = Math.max(original, shore)
        } else {
          const t = clamp((Math.hypot(u,v) - 6) / 8, 0, 1)
          const foundation = site === mill ? Math.max(4, level) : level
          y = lerp(foundation, original, t*t*(3-2*t))
        }
        field[i] = Math.round(y * 64)
      }
    }
  }
}
