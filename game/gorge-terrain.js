import { clamp, lerp, hash32 } from '../src/core.js'
import { aqueduct, aqueductHeight, bridgeHeight, crossing } from './regions.js'

export const gorgeX = -160
export const gorgeZ = -160
export const deck = 15
export const bridgeZ = 39
export const lip = 52
const { abs, sin, cos, hypot, floor } = Math
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function noise(x, z) {
  const i = floor(x), j = floor(z)
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j)
  const a = lerp(hash32(i, j), hash32(i + 1, j), u)
  const b = lerp(hash32(i, j + 1), hash32(i + 1, j + 1), u)
  return lerp(a, b, v) / 2147483648 - 1
}

export function streamCenter(z) {
  return (4 * sin(z * .14) + 1.5 * cos(z * .31)) * smooth(0, 24, -z)
}

export function streamWidth(z) {
  return 9.8 - 4.3 * smooth(2, 35, -z) + 1.25 * sin(z * .44) + .74 * cos(z * .85)
}

export function sculptGorge(field) {
  for (let z = -128; z <= 127; z++) {
    for (let x = -126; x <= 146; x++) {
      const i = (z + gorgeZ + 1024) * 2049 + x + gorgeX + 1024
      const original = field[i] / 64
      const broad = noise(x / 19, z / 23)
      const cracks = noise(x / 5, z / 6)
      const rough = broad * 5 + cracks * 1.6 + noise(x / 2, z / 2) * .55
      const rim = hypot(x * .95, (z + 6) * .88) + broad * 8
      const blend = 1 - smooth(61, 103, rim)
      const side = abs(x)
      const edge = side - 25 - .25 * z - rough
      const shoulder = smooth(-3, 20, edge)
      const valley = 2.6 + rough * .24 + shoulder * (32 + rough * 2 + 7 * sin(.08 * x))
      const face = smooth(11, 37, side)
      const drop = smooth(-.02, 1 + face * 12, -z + face * (rough + 8))
      const summit = 64 + rough * 1.9 + 6 * cos(x * .17 + z * .05)
      let h = lerp(valley, summit, drop)
      const channel = abs(x - streamCenter(z))
      const headwater = smooth(0, 1, -z) * (1 - smooth(47, 60, -z))
      const bankDistance = channel - streamWidth(z) + .78 * cracks
      const bed = lip - .76 + .23 * cracks + .13 * noise(x, z) +
        2.85 * smooth(-2, 4, bankDistance) + 2.3 * smooth(39, 46, -z)
      h = lerp(h, bed, headwater * (1 - smooth(4, 10, bankDistance)))
      const pool = hypot(x, (z - 17) * .82) + rough * .46
      const bank = smooth(13, 26, pool)
      if (z >= 0) {
        h = lerp(-3.8 + cracks * .56, h, bank)
        const ledge = .58 + .14 * sin(x) + .09 * cracks
        h = lerp(h, ledge, (1 - smooth(1.8, 7, z)) * (1 - smooth(13, 26, side)))
        const shelf = smooth(25, 38, side) * (1 - smooth(43, 63, side))
        h = lerp(h, deck - .16 + .13 * cracks, shelf * (1 - smooth(4, 26, abs(z - bridgeZ))))
      }
      h = lerp(original, h, blend)
      const knoll = 13 + .35 * cracks + .085 * (z - 84)
      h = lerp(h, knoll, 1 - smooth(5, 25, hypot(x + 7, z - 85)))
      const bend = 81 + 6 * sin(x * .075) + 4 * sin(x * .15)
      const curve = x - 5 * sin((z - 24) * .085) - .012 * (z - 24) ** 2
      const distance = Math.min(hypot(curve, Math.max(0, z - 76)),
        hypot(Math.max(0, 25 - x), z - bend))
      const river = smooth(18, 36, z) * (1 - smooth(125, 146, x)) *
        (1 - smooth(86, 104, z)) * (1 - smooth(4, 13, distance + cracks))
      h = lerp(h, Math.min(h, -1.75 + .48 * cracks), river)
      field[i] = Math.round(h * 64)
    }
  }
}

export function inGorge(x, z) {
  return Math.hypot(x - gorgeX, z - gorgeZ - 19) < 81
}

export function clearGorge(x, z) {
  const u = x - gorgeX, v = z - gorgeZ
  if (abs(u) > 145 || v < -55 || v > 107) return false
  return (abs(u) < 19 && v < 8) || (abs(u) < 47 && abs(v - bridgeZ) < 7) ||
    (abs(u) < 26 && v >= 0) || (u > 0 && abs(v - 81) < 12)
}

export function caveWidth(depth) {
  return 7 - 2.9 * smooth(0, 6, depth) + 2.4 * smooth(7, 15, depth) - 1.6 * smooth(17, 22, depth)
}

export function caveFloor(x, depth) {
  return .58 + .14 * sin(x) + depth * .048 + .08 * sin(depth * 1.3 + x * .5)
}

export function surfaceAt(x, z, y, ground) {
  if (x >= aqueduct.x - 2 && x <= aqueduct.end && abs(z - aqueduct.z) <= aqueduct.halfWidth) {
    const h = aqueductHeight(x)
    if (y >= h - .32) return Math.max(h, ground)
  }
  if (x >= -4 && x <= 50 && abs(z - crossing) < 2.2 && y >= bridgeHeight(x) - .58)
    return Math.max(bridgeHeight(x), ground)
  const u = abs(x - gorgeX), v = z - gorgeZ
  if (u < 7 && v < 0 && v >= -22 && y < 5) return caveFloor(x - gorgeX, -v)
  if (y >= deck - .55 && u >= 9 && u <= 43 && abs(v - bridgeZ) < 2.25) return Math.max(deck, ground)
  return ground
}

export function constrainGorge(x, z, p) {
  const depth = gorgeZ - z
  if (p.y < 5 && depth > 0 && abs(x - gorgeX) < 7 && p.z > gorgeZ - 22) {
    const width = caveWidth(depth) - 1.1
    if (p.z >= gorgeZ && abs(x - gorgeX) > width) return [x, gorgeZ]
    return [gorgeX + clamp(x - gorgeX, -width, width), Math.max(z, gorgeZ - 21.3)]
  }
  return [x, z]
}
