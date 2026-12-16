import { sights } from './sights.js'
import { heightField, forest } from '../src/world.js'
import { drawBlackpine } from './blackpine.js'
import { drawAlpine, launch, lake, descent } from './alpine.js'
import { aqueduct, drawRoads, houses, hillX, hillZ } from './regions.js'
import { gorgeX, gorgeZ, streamCenter, streamWidth, bridgeZ, lip } from './gorge-terrain.js'

// Same two-metre samples and world origin for the field guide and the compass.
const bands = [
  [54, 127, 170], [60, 170, 192], [116, 212, 208],
  [245, 228, 173], [183, 208, 116], [139, 188, 110],
  [87, 156, 116], [103, 150, 132], [119, 151, 159],
  [152, 180, 191], [192, 216, 227], [235, 245, 241],
]

function relief(ctx, width, depth) {
  const image = ctx.createImageData(width, depth)
  const data = image.data
  const stride = 2049
  for (let v = 0; v < depth; v++) {
    const z = v * 2 - 1024 - gorgeZ
    const stream = z < 0 && z > -46
    const river = stream && streamCenter(z) + gorgeX + 1024
    const radius = stream && streamWidth(z) + 2
    for (let u = 0; u < width; u++) {
      const i = (v * stride + u) * 2
      const h = heightField[i] / 64
      const water = stream && Math.abs(u * 2 - river) < radius && h < lip
      const band = h < -7 ? 0 : h < -2 || water ? 1 : h <= 0 ? 2 :
        h < 1.3 ? 3 : h < 12 ? 4 : h < 33 ? 5 : h < 67 ? 6 :
        h < 94 ? 7 : h < 132 ? 8 : h < 177 ? 9 : h < 209 ? 10 : 11
      const rgb = bands[band]
      // Sun from the northwest, with fine contour lines at twenty metre intervals.
      const slope = (heightField[i + 2] + heightField[i + 2 * stride] - 2 * heightField[i]) / 64
      const contour = h > 18 && h % 20 < .8 ? -11 : 0
      const light = band < 3 ? 0 : Math.max(-39, Math.min(29, slope * 9)) + contour
      const k = (v * width + u) * 4
      data[k] = rgb[0] + light
      data[k+1] = rgb[1] + light
      data[k+2] = rgb[2] + light * .66
      data[k+3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
}

export function trailChart() {
  const chart = document.createElement('canvas')
  chart.width = 1024
  chart.height = 768
  const ctx = chart.getContext('2d')
  relief(ctx, chart.width, chart.height)
  const scale = chart.width / 2048
  ctx.setTransform(scale, 0, 0, scale, 1024 * scale, 1024 * scale)
  ctx.fillStyle = '#18575291'
  ctx.beginPath()
  for (let i = 0; i < forest.length; i += 4) {
    const x = forest[i], z = forest[i+1]
    if (forest[i+2] < 9 || forest[i+3] > .19) continue
    ctx.moveTo(x-5, z)
    ctx.lineTo(x, z-13)
    ctx.lineTo(x+5, z)
    ctx.closePath()
  }
  ctx.fill()
  ctx.translate(gorgeX, gorgeZ)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#e5d2a2'
  ctx.fillRect(-43, bridgeZ - 2, 34, 4)
  ctx.fillRect(9, bridgeZ - 2, 34, 4)
  ctx.fillStyle = '#b5e6ea'
  ctx.fillRect(-9, 0, 18, 11)
  ctx.setTransform(scale, 0, 0, scale, 1024 * scale, 1024 * scale)
  ctx.strokeStyle = '#826f50'
  ctx.lineWidth = 4
  for (const r of [32, 47, 62, 77]) {
    ctx.beginPath()
    ctx.ellipse(hillX, hillZ, r, r / 1.15, 0, .15, Math.PI * 2 - .15)
    ctx.stroke()
  }
  ctx.strokeStyle = '#fff0af'
  drawRoads(ctx)
  ctx.fillStyle = '#a44d39'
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
  for (const point of sights) {
    ctx.fillStyle = '#176a62'
    ctx.strokeStyle = '#ffedb2'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(point.x,point.z,7,0,Math.PI*2)
    ctx.fill()
    ctx.stroke()
  }
  return chart
}
