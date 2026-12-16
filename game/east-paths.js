import { clamp, lerp } from '../src/core.js'
import { climb, descent, drawAlpine } from './alpine.js'
import { eastLegs, offGround, swimLeg, trestle, causeway } from './blackpine.js'

// One texture covers both loops east of the village. Keep the bounds in sync
// for terrain shading, foliage exclusion and grading across shared junctions.
export const north = 736
function smooth(a, b, r) {
  const t = clamp((r-a)/(b-a),0,1)
  return t*t*(3-2*t)
}

let mask
export function eastPath(x, z, paths = mask) {
  if (!paths || x < 0 || x >= 1024 || z < -north || z >= 1024 - north) return 0
  return paths[(Math.floor(z + north) * 1024 + Math.floor(x)) * 4 + 3] / 255
}

function drawRoutes(ctx) {
  drawAlpine(ctx)
  for (const leg of eastLegs) {
    ctx.beginPath()
    for (let i=0; i<leg.length; i++) {
      const [x,z,y] = leg[i]
      if (!i || y === undefined || leg[i-1][2] === undefined || swimLeg(leg[i-1],leg[i])) ctx.moveTo(x,z)
      else ctx.lineTo(x,z)
    }
    ctx.stroke()
  }
}

export function gradePaths(field) {
  const routes = [climb, descent, ...eastLegs]
  // Use the closest segment once per sample, including the insides of bends.
  const nearest = new Float32Array(1024 * 1024).fill(Infinity)
  const grade = new Float32Array(nearest.length)
  for (const trail of routes) {
    for (let j = 1; j < trail.length; j++) {
      const [a, b, h] = trail[j - 1], [c, d, k] = trail[j]
      if (h === undefined || k === undefined || offGround(trail[j-1],trail[j])) continue
      const dx = c - a, dz = d - b
      for (let z = Math.min(b,d) - 24; z <= Math.max(b,d) + 24; z++) {
        for (let x = Math.min(a,c) - 24; x <= Math.max(a,c) + 24; x++) {
          const t = clamp(((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz), 0, 1)
          const dist = Math.hypot(x-a-t*dx, z-b-t*dz)
          const i = (z + north)*1024 + x
          if (dist >= nearest[i] || dist > 24) continue
          nearest[i] = dist
          grade[i] = lerp(h, k, t)
        }
      }
    }
  }
  for (let i = 0; i < nearest.length; i++) {
    if (nearest[i] > 24) continue
    const x = i % 1024, z = Math.floor(i / 1024) - north
    if (x < 52 || (z < -620 && x > 499 && x < 540)) continue
    const index = (z + 1024) * 2049 + x + 1024
    const radius = z > 182 ? 10 : 24
    const strength = (1 - smooth(3, radius, nearest[i])) * smooth(51, 61, x)
    field[index] = Math.round(lerp(field[index], grade[i]*64, strength))
  }
  // Recess the banks under each deck without changing the ground above
  // the approaches. Keep the central channel open under the timber bridge.
  for (const { start, end, y, z } of [trestle, causeway]) {
    for (let x = start + 1; x < end; x++) {
      for (let j = -3; j <= 3; j++) {
        const i = (z+j+1024)*2049 + x+1024
        field[i] = Math.min(field[i], Math.floor((y-.3)*64))
      }
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.translate(0, north)
  ctx.strokeStyle = '#000'
  ctx.lineWidth = 3.7
  drawRoutes(ctx)
  // Same red/alpha layout as the village roads, at one texel per metre.
  ctx.globalCompositeOperation = 'source-atop'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.35
  drawRoutes(ctx)
  mask = ctx.getImageData(0, 0, 1024, 1024).data
  return mask
}
