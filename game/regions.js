import { clearSight, shapeSights, mill, garden } from './sights.js'
import { clearEast, plantBlackpine } from './blackpine.js'
import { eastPath } from './east-paths.js'
import { inMeadow } from './alpine.js'
import { clamp, lerp, mulberry32 } from '../src/core.js'

const { abs, hypot, sin, cos } = Math
export const summit = 54
export const hillX = -306, hillZ = -24
export const crossing = 56
export const aqueduct = {
  x: -249, z: -46, top: 32.03, span: 14, arches: 5, halfWidth: 2.5,
  junction: -246, descent: -177, end: -121, foot: 2.7,
}
export function aqueductHeight(x) {
  const { top, descent, end, foot } = aqueduct
  return lerp(top, foot, clamp((x - descent) / (end - descent), 0, 1))
}
export function overAqueduct(x, z) {
  return x >= aqueduct.x - 2 && x <= aqueduct.end && abs(z - aqueduct.z) <= aqueduct.halfWidth
}
export function onAqueduct(p) {
  return overAqueduct(p.x, p.z) && abs(p.y - aqueductHeight(p.x)) <= .32
}
export const houses = [
  [-26, 39, 9, 12, .21, 2],
  [-49, 43, 13, 11, .54, 2],
  [-63, 61, 8, 11, 1.85, 1],
  [-33, 72, 10, 9, 2.73, 1],
  [-59, 19, 8, 10, .48, 1],
  [-18, 17, 7, 9, -.4, 1],
]
export const roads = [
  [[-32, 10], [-28, 6], [mill.x + 2, mill.z + 3]],
  [[-145, 15], [-140, 27], [garden.x + 6, garden.z - 5]],
  [[-12, 104], [-17, 84], [-14, 64], [-12, 56], [-18, 48], [-24, 45], [-34, 41], [-38, 28], [-32, 10], [-48, -11], [-90, -22], [-126, -44], [-160, -67]],
  [[64, 85], [57, 61], [49, 56], [-14, 56], [-30, 57], [-42, 54], [-55, 59], [-80, 52], [-118, 25], [-145, 15], [-164, -9], [-183, -24], [-313, -24]],
  [[-42, 54], [-45, 49]],
  [[-35, 42], [-51, 31], [-56, 23]],
  [[-38, 27], [-20, 22]],
  [[-18, 83], [-23, 69], [-30, 66], [-32, 57]],
  [[-145, 15], [-189, 35], [-226, 19], [-240, -6], [-238, -24]],
  [[aqueduct.junction, hillZ], [aqueduct.junction, aqueduct.z]],
  [[aqueduct.end, aqueduct.z], [-107, -41], [-90, -22]],
]

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function bridgeHeight(x) {
  return 1.68 + 4.5 * (1 - ((x - 23) / 27) ** 2)
}

export function hillRadius(angle, radius) {
  return radius + (1.6 * sin(angle * 3) + sin(angle * 7) + .5 * cos(angle * 11)) * radius / 42
}

export function highlandHeight(x, z, original) {
  const u = x - hillX, v = z - hillZ
  const d = hypot(u, v * 1.15)
  if (d > 122) return original
  const angle = Math.atan2(v * 1.15, u)
  const r = d * 42 / hillRadius(angle, 42)
  const grain = sin(x * .31 + z * .08) * cos(z * .43) + .52 * sin(.74 * x + .5 * z)
  let y = summit + .09 * grain
  for (const edge of [32, 47, 62, 77]) {
    y -= 8.5 * smooth(edge - 2, edge + 3, r + grain * .7)
  }
  y += smooth(31, 55, r) * grain * .68
  y = lerp(y, original, smooth(78, 108, r))
  const ramp = lerp(summit, 6, clamp((u - 25) / 100, 0, 1))
  y = lerp(y, ramp + grain * .055, smooth(18, 25, u) * (1 - smooth(3, 10, abs(v))) * (1 - smooth(102, 121, u)))
  const dx = abs(x - aqueduct.junction)
  if (dx < 10 && z < hillZ - 2 && z > aqueduct.z - 9) {
    const landing = smooth(hillZ - 9, hillZ - 2, z)
    const branch = lerp(aqueduct.top - .04, ramp, landing)
    const blend = (1 - smooth(2.6, 9, dx)) * smooth(aqueduct.z - 9, aqueduct.z - 2, z)
    y = lerp(y, branch, blend)
  }
  return y
}

const resolution = 2, width = 1024, depth = 512
let pathMask
export function drawRoads(ctx) {
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const [start, ...points] of roads) {
    ctx.beginPath()
    ctx.moveTo(...start)
    for (const point of points) ctx.lineTo(...point)
    ctx.stroke()
  }
}

export function sculptRegions(field) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = depth
  const ctx = canvas.getContext('2d')
  ctx.setTransform(resolution, 0, 0, resolution, 896, 256)
  ctx.strokeStyle = ctx.fillStyle = '#000'
  for (const size of [5, 4, 3, 2.2]) {
    ctx.globalAlpha = size === 2.2 ? 1 : .3
    ctx.lineWidth = size
    drawRoads(ctx)
  }
  ctx.beginPath()
  ctx.ellipse(-36, 55, 10, 5, -.23, 0, 2 * Math.PI)
  ctx.fill()
  for (const [x, z, w, d, angle] of houses) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-angle)
    ctx.fillRect(-w / 2 - .5, -d / 2 - .5, w + 1, d + 1.7)
    ctx.restore()
  }
  // Red carries foot wear. Keep the original alpha for foliage and clearings.
  ctx.globalCompositeOperation = 'source-atop'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.35
  drawRoads(ctx)
  pathMask = ctx.getImageData(0, 0, width, depth).data
  for (let z = -128; z < 128; z++) {
    for (let x = -448; x < 64; x++) {
      const i = (z + 1024) * 2049 + x + 1024
      let y = highlandHeight(x, z, field[i] / 64)
      if (x > -95 && x < -5 && z > -8 && z < 102) {
        const rolling = sin(.12 * x + .05 * z) * cos(.16 * z) + .42 * sin(.24 * x - .15 * z)
        y += (.65 + .78 * rolling) * (1 - smooth(32, 48, hypot(x + 49, z - 46)))
        for (const [a, b, w, d] of houses) {
          y = lerp(y, 2.35 + .45 * sin(a * .3), 1 - smooth(hypot(w, d) * .5, 12, hypot(a - x, b - z)))
        }
      }
      if (x >= -9 && x <= 55 && abs(z - crossing) < 8) {
        const edge = abs(x - 23)
        const bank = smooth(21, 26, edge) * (1 - smooth(27, 32, edge))
        y = lerp(y, bridgeHeight(clamp(x, -4, 50)) - .05, bank * (1 - smooth(2, 8, abs(z - crossing))))
      }
      field[i] = Math.round(y * 64)
    }
  }
  shapeSights(field)
  return { data: pathMask, width, depth }
}

export function pathAt(x, z, paths = pathMask, east) {
  if (x > 51) return eastPath(x, z, east)
  if (!paths || x < -448 || x >= 64 || z < -128 || z >= 128) return 0
  return paths[(Math.floor(x * 2 + 896) + Math.floor(z * 2 + 256) * width) * 4 + 3] / 255
}

export function clearRegion(x, z) {
  if (clearSight(x, z)) return true
  if (x > 51) return clearEast(x,z) || inMeadow(x, z) || eastPath(x, z) > 0 ||
    eastPath(x-2, z) > 0 || eastPath(x+2, z) > 0 || eastPath(x, z-2) > 0 || eastPath(x, z+2) > 0
  if (x < -448 || x > 64 || z < -128 || z > 128) return false
  if (hypot(x - hillX, z - hillZ) < 39 ||
      (x > aqueduct.x - 8 && x < aqueduct.end + 5 && abs(z - aqueduct.z) < 5)) return true
  if (x > -72 && x < 52 && abs(z - crossing) < 6) return true
  return pathAt(x, z) > 0 || pathAt(x - 2, z) > 0 || pathAt(x + 2, z) > 0 ||
    pathAt(x, z - 2) > 0 || pathAt(x, z + 2) > 0
}

export function regionalForest(forest, height) {
  const random = mulberry32(1550)
  const planted = []
  for (const [x, z, count, h] of [
    [-8, 22, 5, 9], [-34, 24, 4, 7], [-63, 33, 6, 13], [-80, 62, 8, 9],
    [-85, 41, 8, 15], [-57, 76, 5, 12], [-39, 83, 4, 8], [-22, 86, 3, 7],
    [-55, 8, 8, 12], [-11, 31, 4, 6], [-62, 6, 5, 15], [-15, 69, 3, 5],
    [-105, 54, 7, 11], [-99, 2, 10, 10], [-115, 10, 4, 8], [-112, -8, 7, 12],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = x + random() * 12 - 6, b = z + random() * 12 - 6
      if (clearRegion(a, b) || a > -7 || (abs(a + 12) < 4 && b > 52)) continue
      planted.push(a, b, h * (.46 + random() * .76), random())
    }
  }
  for (let i = 0; i < 230; i++) {
    const angle = random() * Math.PI * 2
    const r = 22 + random() * 11
    const x = 786 + r * cos(angle), z = -664 + r * sin(angle)
    if (x < 757 || Math.abs(z + 664) < 12 || hypot(x - 794, z + 674) < 13 ||
          eastPath(x, z) || eastPath(x-3, z) || eastPath(x+3, z)) continue
    planted.push(x, z, 4 + random() * 11, random())
  }
  plantBlackpine(planted, height, clearRegion)
  const trees = new Float32Array(forest.length + planted.length)
  trees.set(planted)
  let k = planted.length
  for (let i = 0; i < forest.length; i += 4) {
    const u = forest[i] - hillX, v = forest[i + 1] - hillZ
    const r = hypot(u, v * 1.15)
    const thin = r < 96 || (u > 0 && u < 146 && abs(v) < 44)
    if (thin && (random() < .86 || (u > 0 && abs(v) < 32))) continue
    trees[k++] = forest[i]
    trees[k++] = forest[i + 1]
    trees[k++] = forest[i + 2] * (thin ? .48 : 1)
    trees[k++] = forest[i + 3]
  }
  return trees.subarray(0, k)
}
