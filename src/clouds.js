import * as T from 'three'
import { mulberry32 } from './core.js'

// The red channel holds cloud cover, green holds the height of the sunlit cap.
// The sky shader lights the same contours for morning, afternoon and storms.
export function cloudBanks() {
  const canvas = document.createElement('canvas')
  canvas.width = 3072
  canvas.height = 640
  const ctx = canvas.getContext('2d')
  const random = mulberry32(729)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const fringe = mulberry32(126)
  function puff(x, y, rx, ry, light) {
    for (const shift of [-canvas.width, 0, canvas.width]) {
      if (x + shift + 1.5 * rx < 0 || x + shift - 1.5 * rx > canvas.width) continue
      const gradient = ctx.createLinearGradient(0, y - ry, 0, y + ry)
      gradient.addColorStop(0, 'rgb(255,255,0)')
      gradient.addColorStop(.14, 'rgb(255,238,0)')
      gradient.addColorStop(.52, 'rgb(255,' + light + ',0)')
      gradient.addColorStop(1, 'rgb(255,52,0)')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.ellipse(x + shift, y, rx, ry, -.07, 0, 2 * Math.PI)
      // Break the large round silhouettes into scalloped banks with trailing wisps.
      if (ry > 7) {
        const edge = mulberry32(Math.floor(x * 33 + y * 91))
        for (let k = 0; k < 16; k++) {
          const angle = (k + edge()) * Math.PI / 8
          const u = x + shift + Math.cos(angle) * rx * .92
          const v = y + Math.sin(angle) * ry * .94
          const size = ry * (.1 + edge() * .26)
          ctx.moveTo(u + size * 1.45, v)
          ctx.ellipse(u, v, size * 1.45, size, 0, 0, Math.PI * 2)
        }
      }
      ctx.fill()
    }
  }
  for (let i = 0; i < 20; i++) {
    const x = i * 154 + random() * 75
    const floor = i % 2 ? 602 - random() * 43 : 526 - random() * 137
    const size = 34 + random() * 69
    for (let j = 0; j < 28; j++) {
      const side = random() * 2 - 1
      const radius = (.16 + random() * .49) * size * (1 - .74 * Math.abs(side))
      const lift = (1 - Math.abs(side)) ** 2 * size
      puff(x + side * size * 1.85, floor - lift - radius * .2, radius * 1.25, radius, 110 + random() * 80)
    }
    for (let j = 0; j < 18; j++) {
      const side = fringe() * 2 - 1
      puff(x + side * size * 2.2, floor - size * (.14 + fringe() * .19), size * (.28 + fringe() * .72), size * (.045 + fringe() * .07), 167)
    }
    for (let j = 0; j < 9; j++) {
      puff(x + (random() - .5) * size * 5, floor + random() * 26, size * (.14 + random() * .7), 1 + random() * 5, 187)
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.wrapS = T.RepeatWrapping
  return map
}
