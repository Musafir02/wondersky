import { clamp, lerp } from '../src/core.js'

// x, z and graded trail elevation in metres. The village bridge keeps its own deck.
export const climb = [
  [-34, 56], [23, 56], [52, 56, 1.8], [68, 38, 4], [75, 5, 10],
  [60, -37, 12], [82, -86, 30], [116, -131, 55], [110, -177, 66],
  [146, -221, 53], [192, -242, 38], [221, -284, 37], [265, -322, 38],
  [311, -362, 46], [344, -402, 63], [322, -439, 82], [369, -465, 108],
  [416, -445, 132], [451, -479, 154], [419, -518, 172], [463, -556, 188],
  [430, -591, 201], [410, -635, 215], [439, -664, 226], [475, -664, 230],
  [510, -664, 230],
]
export const descent = [
  [779, -664, 188], [792, -628, 189], [766, -584, 191], [719, -544, 196],
  [663, -522, 209], [644, -475, 213], [599, -433, 205], [552, -410, 202],
  [512, -369, 198], [476, -318, 173], [435, -284, 148], [392, -303, 119],
  [365, -269, 96], [329, -245, 72], [285, -220, 46], [242, -191, 32],
  [201, -171, 45], [209, -117, 43], [195, -66, 28], [161, -22, 20],
  [127, 17, 15], [91, 44, 8], [52, 56, 1.8], [23, 56], [-34, 56],
]
export const launch = climb.at(-1)
export const cabin = [794, -674]
export const lake = { x: 637, z: -664, level: 184, rx: 103, rz: 87 }
export function inBasin(x, z) {
  return x > 520 && Math.hypot((x - 665) / 181, (z + 664) / 122) < 1
}
export const inMeadow = (x, z) => Math.hypot(x - 786, (z + 664) * .92) < 43
export function waterLevel(x, z) {
  return Math.abs(x - lake.x) < 122 && Math.abs(z - lake.z) < 108 ? lake.level : 0
}

const smooth = (a, b, r) => {
  const t = clamp((r - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const { hypot, sin, cos, abs } = Math
function basinHeight(x, z, original) {
  const u = x - lake.x, v = z - lake.z
  const grain = sin(.17*x + .21*z) + .6*cos(.39*z - .07*x) + .32*sin(.56*x + .23*z)
  const r = hypot(u / lake.rx, v / lake.rz) + .024*grain + .047*sin(.063*z + .02*x)
  const margin = smooth(1.1, 1.8, r)
  let y = lerp(169, 187 + grain, smooth(.62, 1.09, r))
  y = lerp(y, Math.max(original, 192 + 7*grain), margin)
  // A serrated cirque beyond the eastern shore, with two gaps down to the water.
  const ridge = hypot(u * .73, v)
  const teeth = 36*sin(.036*z + .027*x) + 21*cos(.073*x - .031*z) + 9*grain
  const crest = 202 + 30*sin(.023*z) + 10*cos(.057*x)
  const peak = Math.max(0, 126 + teeth - 1.53*abs(ridge - crest))
  const wall = smooth(1.13, 1.95, r) * smooth(-95, 20, u)
  y = lerp(y, Math.max(y, 185 + peak), wall)
  y = lerp(y, original, smooth(2.38, 3.04, r))
  const meadow = hypot(x - 785, (z + 664)*.92)
  y = lerp(y, 188 + .16*grain*smooth(12, 35, meadow), 1 - smooth(33, 56, meadow))
  // The last few metres slope gently so a walking launch works at the lip.
  const lip = x - launch[0]
  const drop = smooth(2, 24, lip)
  const ramp = 230 - 43*drop - .09*clamp(lip, -6, 8)
  const weight = smooth(-22, -11, lip) * (1 - smooth(25, 41, lip)) * (1 - smooth(6, 34, abs(v)))
  const west = smooth(-151, -110, u)
  const terrain = lerp(lerp(original, y, west), ramp, weight)
  const edge = Math.max(abs(u)/122, abs(v)/108)
  return lerp(terrain, Math.max(terrain, lake.level + 2), smooth(.92, .99, edge) * (1 - smooth(1, 1.13, edge)))
}

export function drawAlpine(ctx) {
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const trail of [climb, descent]) {
    ctx.beginPath()
    for (const [x, z] of trail) ctx.lineTo(x, z)
    ctx.stroke()
  }
}

let mask
export function alpinePath(x, z) {
  if (!mask || x < 0 || x >= 1024 || z < -896 || z >= 128) return 0
  return mask[(Math.floor(z + 896) * 1024 + Math.floor(x)) * 4 + 3] / 255
}

export function sculptAlpine(field) {
  for (let z = -940; z < -390; z++) {
    for (let x = 318; x <= 960; x++) {
      const i = (z + 1024) * 2049 + x + 1024
      field[i] = Math.round(basinHeight(x, z, field[i] / 64) * 64)
    }
  }
  // Use the closest segment once per sample, including the insides of bends.
  const nearest = new Float32Array(1024 * 1024).fill(Infinity)
  const grade = new Float32Array(nearest.length)
  for (const trail of [climb, descent]) {
    for (let j = 1; j < trail.length; j++) {
      const [a, b, h] = trail[j - 1], [c, d, k] = trail[j]
      if (h === undefined || k === undefined) continue
      const dx = c - a, dz = d - b
      for (let z = Math.min(b,d) - 24; z <= Math.max(b,d) + 24; z++) {
        for (let x = Math.min(a,c) - 24; x <= Math.max(a,c) + 24; x++) {
          const t = clamp(((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz), 0, 1)
          const dist = hypot(x-a-t*dx, z-b-t*dz)
          const i = (z + 896)*1024 + x
          if (dist >= nearest[i] || dist > 24) continue
          nearest[i] = dist
          grade[i] = lerp(h, k, t)
        }
      }
    }
  }
  for (let i = 0; i < nearest.length; i++) {
    if (nearest[i] > 24) continue
    const x = i % 1024, z = Math.floor(i / 1024) - 896
    if (x < 52 || (z < -620 && x > 499 && x < 540)) continue
    const index = (z + 1024) * 2049 + x + 1024
    const strength = (1 - smooth(3, 24, nearest[i])) * smooth(51, 61, x)
    field[index] = Math.round(lerp(field[index], grade[i]*64, strength))
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.translate(0, 896)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 3.7
  drawAlpine(ctx)
  mask = ctx.getImageData(0, 0, 1024, 1024).data
  return mask
}
