import * as T from 'three'
import { hash32, lerp, mulberry32 } from './core.js'
import { trestle, causeway } from '../game/blackpine.js'
import { gorgeX, gorgeZ } from '../game/gorge-terrain.js'
import { inMeadow } from '../game/alpine.js'
import { surfaceLevel } from '../game/terrain.js'

export const grain = new Uint8Array(256 * 256)
const random = mulberry32(440)
for (let i = 0; i < grain.length; i++) grain[i] = random() * 256

export function fieldAt(x, z) {
  const i = Math.floor(x), j = Math.floor(z)
  const a = i & 255, b = (i + 1) & 255
  const u = (j & 255) * 256, v = ((j + 1) & 255) * 256
  return lerp(lerp(grain[u + a], grain[u + b], x - i),
    lerp(grain[v + a], grain[v + b], x - i), z - j) / 255
}

export function sampleCanopy(data, x, z) {
  if (x < -1024 || x >= 1024 || z < -1024 || z >= 1024) return 0
  return data[Math.floor(z + 1024) * 2048 + Math.floor(x + 1024)] / 255
}

export function structure(x, z) {
  return (x >= trestle.start - 1 && x <= trestle.end + 1 && Math.abs(z - trestle.z) < 2.6) ||
    (x >= causeway.start - 1 && x <= causeway.end + 1 && Math.abs(z - causeway.z) < 2.6) ||
    (x > 319 && x < 353 && Math.abs(z - 82) < 3.6) ||
    (x > 364 && x < 384 && Math.abs(z - 82) < 11) ||
    (Math.abs(x - gorgeX) < 14 && z > gorgeZ - 90 && z < gorgeZ + 3) ||
    (x > gorgeX - 11 && x < gorgeX - 3 && Math.hypot(x - gorgeX + 7, z - gorgeZ - 80) < 4)
}

export function scatter(i, j, side, canopyAt, density, height, pathAt) {
  const random = mulberry32(hash32(i, j))
  const cells = side * side
  const shift = Math.floor(random() * cells)
  const data = new Float32Array(density * 8)
  let offset = 0
  for (let k = 0; k < density; k++) {
    const cell = (k * 137 + shift) % cells
    const x = i * 8 + (cell % side + .1 + .8 * random()) * 8 / side
    const z = j * 8 + (Math.floor(cell / side) + .1 + .8 * random()) * 8 / side
    const seed = (k + random()) / cells
    const size = random()
    const y = height(x, z)
    const bank = y - surfaceLevel(x, z)
    if (bank < .13 || (y > 81 && !inMeadow(x, z)) || structure(x, z)) continue
    // Break up the half-metre texels of the trail mask along the verge.
    const trail = pathAt(x + (size - .5) * .46, z + (random() - .5) * .46)
    if (trail > .14 + size * .47) continue
    const dx = height(x + .65, z) - y, dz = height(x, z + .65) - y
    const slope = dx * dx + dz * dz
    if (slope > .19) continue
    const canopy = canopyAt(x, z)
    const patch = fieldAt(x * .31, z * .31)
    const reed = bank < .66
    if (reed && (patch < .47 || slope > .095)) continue
    const growth = fieldAt(x * .085 + 4, z * .085 + 12)
    const dry = fieldAt(x * .052, z * .052)
    const tall = T.MathUtils.smoothstep(.63 * growth + .37 * patch, .25, .84)
    if (random() < canopy * .52 + Math.max(0, slope - .08) * 3 + trail * .72 + .18 * (1 - tall) ** 3) continue
    const elk = Math.hypot((x + 106) / 14, (z - 59 - (x + 106) * .32) / 7)
    const bankGrass = Math.hypot((x + 10) / 5, (z - 82) / 16)
    const stand = 1 - T.MathUtils.smoothstep(Math.min(elk, bankGrass) + .46 * (patch - .5), .49, 1.14)
    const wild = T.MathUtils.smoothstep(.72 * growth + .28 * patch, .64, .84)
    const heightMix = Math.max(stand, wild) * (1 - T.MathUtils.smoothstep(slope, .035, .14))
    const tallStand = heightMix * (1 - T.MathUtils.smoothstep(canopy, .05, .45)) * (1 - T.MathUtils.smoothstep(trail, 0, .23))
    let h = (.24 + size * .18 + tall * (.21 + size * .31)) * (1 - .48 * canopy) * (1 - trail) ** 2
    let kind = random() < .46 + .5 * canopy - .35 * tall ? 0 : 1
    if (reed) {
      kind = 3
      h = .48 + size * .55 + .5 * tallStand
    } else if (tallStand > 0) {
      h = lerp(h, .94 + .53 * size + .14 * patch, tallStand)
      if (random() < .46 * tallStand) kind = 2
    } else if (random() < (.07 + .54 * dry) * tall && canopy < .36) {
      kind = 2
      h *= 1.25
    }
    data[offset++] = x
    data[offset++] = y - .042
    data[offset++] = z
    // Feather the hard half-metre mask edge with short, scattered growth.
    if (!reed && trail < .05 && (pathAt(x+.39,z) + pathAt(x-.39,z) +
        pathAt(x,z+.39) + pathAt(x,z-.39)) > .45) h *= .28 + size * .49
    data[offset++] = h
    data[offset++] = seed
    data[offset++] = kind + canopy * .999
    data[offset++] = dx / .65
    data[offset++] = dz / .65
  }
  return data.subarray(0, offset)
}
