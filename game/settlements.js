import { height, scene } from '../src/world.js'
import { builders, stone, trim, moss, enamel, gold } from './masonry.js'
import { hillX, hillZ, summit, hillRadius, aqueduct as bridge, aqueductHeight } from './regions.js'
import { regionalShadows } from './light.js'
import { village } from './village.js'

const { sin, cos, atan2, hypot, PI } = Math

function citadel({ site, random }) {
  function pier(frame, x, bottom, top, depth, size = 1.8) {
    frame.box(x, bottom, 0, size, top - bottom, depth, stone, 1, true)
    for (const [level, w, h] of [[bottom, .6, .72], [bottom + .72, .32, .25], [top - .7, .29, .29], [top - .41, .57, .42]]) {
      frame.box(x, level, 0, size + w, h, depth + w, trim, 1.09)
    }
  }
  function broken(frame, x, y, span, depth, rows) {
    for (let row = 0; row < rows; row++) {
      const count = Math.floor(span / 1.03)
      for (let i = 0; i < count; i++) {
        if (i > count - row - 1 || (row === rows - 1 && random() < .38)) break
        frame.box(x - span / 2 + (i + .5) * span / count, y + .46 * row, 0,
          span / count - .01, .46, depth * (.9 + .16 * random()), trim, .74 + .39 * random())
      }
    }
  }
  function tower(x, z, y, tall, size, roofed = false) {
    const base = site(x, y, z)
    base.box(0, -1.4, 0, size + .84, 2.37, size + .84, stone, .85)
    base.box(0, .97, 0, size + .97, .39, size + .97, trim)
    base.box(0, 1.36, 0, size, tall - 1.36, size, stone, .92)
    for (const h of [tall * .55, tall - .48, tall + 5.2]) base.box(0, h, 0, size + .58, .5, size + .58, trim, 1.17)
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2, d = size / 2 - .55
      const frame = site(x + d * sin(a), y, z + d * cos(a), a)
      frame.box(-d, -.36, 0, 1.5, tall + 5.64, 1.5, stone)
      frame.arch(0, tall + 3, 0, d - .7, 1.52, 1, .45, tall + 5.2, 11)
      frame.box(0, tall * .64, .562, .32, 1.68, .06, stone, .18)
      if (!roofed) broken(frame, 0, tall + 5.7, size - .3, 1.16, 2 + i % 2)
    }
    if (roofed) base.spire(tall + 5.7, size * .63, 12)
  }

  const facade = site(hillX - 1, summit, hillZ, PI / 2)
  for (const x of [-11, -4, 4, 11]) {
    pier(facade, x, -.52, 7.1, 2.7, 2.1)
    facade.box(x, 7.1, 0, 2.1, 11, 2.22)
    facade.box(x, -.7, 1.26, 1.3, 17.9, 1.12, stone, .91)
    facade.box(x, 17.2, 1.26, 1.43, .54, 1.43, trim)
  }
  for (const x of [-7.5, 0, 7.5]) {
    const r = x === 0 ? 2.96 : 2.46
    facade.arch(x, 7.08, 0, r, r, 2.22, .64, 11)
    facade.box(x, 11, 0, x ? 5 : 6, 1.64, 2.22)
    facade.arch(x, 15.02, 0, r, 2.33, 2.22, .47, 18.1)
    facade.box(x, 12.5, 0, .31, 5, .62, trim, 1.21)
  }
  facade.box(0, 10.91, 0, 24.52, .48, 2.66, trim, 1.13)
  facade.box(0, 18, 0, 24.3, .52, 2.6, trim, 1.1)
  for (const side of [-1, 1]) {
    const ends = [[2.1, 18.51], [11.85, 18.51], [2.1, 26.3]].map(([u, v]) => [side * u, v])
    facade.prism(side === 1 ? ends : ends.reverse(), 0, 2.01, stone)
    for (let i = 0; i < 10; i++) {
      facade.solid(side * (2.59 + i * .975), 18.51, 0, .975, 7.79 - i * .779, 2.01)
    }
    facade.box(6.97 * side, 22.15, 0, 12.72, .52, 2.44, trim, 1.2, false, -side * .675)
    const nave = site(hillX - 1, summit, hillZ + side * 11)
    for (let i = 1; i <= 3; i++) {
      const x = -i * 6.45
      const ruined = side === 1 && i >= 2
      const h = ruined ? 2.86 + random() * 2 : 7.1
      pier(nave, x, -.4, h, 2.1)
      if (ruined) {
        broken(nave, x, h, 2.11, 1.97, 2)
        continue
      }
      nave.arch(x + 3.22, h, 0, 2.33, 2.44, 2.08, .53, 10.92)
      nave.box(x + 3.22, 10.89, 0, 6.47, .48, 2.49, trim)
      broken(nave, x + 3.22, 11.37, 6.46, 2.1, 2 + i)
    }
    const gallery = site(hillX + 11, summit, hillZ + side * 17)
    for (let i = -1; i <= 2; i++) {
      const x = 6 * i
      pier(gallery, x, -1, 4.4, 1.73, 1.52)
      if (i === 2 || (i === 1 && side === 1)) continue
      gallery.arch(x + 3, 4.4, 0, 2.25, 2.25, 1.68, .49, 7.43)
      broken(gallery, x + 3, 7.43, 6, 1.74, 3)
    }
  }
  facade.arch(0, 24.45, 0, 2.1, 2.1, 2.01, .56, 0)
  facade.box(0, 18.5, 0, .39, 8, .89, trim)
  const gate = site(hillX + 24, summit, hillZ, PI / 2)
  for (const side of [-1, 1]) {
    pier(gate, 4.45 * side, -1.2, 5.65, 2.8, 2.6)
    gate.box(4.45 * side, 2, 1.4, 1.64, 4.88, .11, enamel, 1, false)
    gate.box(4.45 * side, 3.45, 1.52, .89, .89, .11, gold, 1, false, PI/4)
    gate.box(9.4 * side, -1.55, 0, 7.5, 6.63, 2.12, stone, .96, true)
    broken(gate, 9.4 * side, 5.08, 7.5, 2.1, 5)
  }
  gate.arch(0, 5.65, 0, 3.18, 3.23, 2.71, .75, 10.16)
  gate.box(0, 10.16, 0, 8.08, .63, 2.97, trim)
  broken(gate, 0, 10.79, 8, 2.68, 3)
  tower(-315, -40, summit, 18, 6.77, true)
  tower(-286, -10, summit, 9, 5.7)
  tower(-368, -9, height(-368, -9), 14, 5.36)
  for (let i = 0; i < 225; i++) {
    const x = hillX + random() * 40 - 20, z = hillZ + (random() > .5 ? 1 : -1) * (5 + random() * 14)
    const s = .14 + random() ** 3 * 1.23
    const ruin = site(x, height(x, z), z, random() * PI)
    ruin.box(0, -s * .27, 0, s, .65 * s, .75 * s, trim, .66 + .42 * random(), false, random() - .5)
  }
}

function ramparts({ site, random }) {
  const stair = site(hillX + 25, summit, hillZ)
  for (let i = 0; i < 144; i++) {
    const u = (i + .5) * .5
    const y = -.48 * u
    const offset = (i % 2 === 0 ? .44 : -.53) + random() * .26
    stair.box(u, y - .21, (offset - 2) / 2, .49, .32, 2 + offset, trim, .9 + random() * .19, false)
    stair.box(u, y - .21, (offset + 2) / 2, .49, .32, 1.98 - offset, trim, .9 + random() * .19, false)
    if (i % 3 === 0) for (const side of [-1, 1]) {
      if (side < 0 && Math.abs(hillX + 25 + u - bridge.junction) < 2.8) continue
      stair.box(u, y - .86, side * 2.3, 1.65, 1.17, .57, stone, .99, true, -.448)
      if (i % 21 === 0) {
        stair.box(u, y - .56, side * 2.3, 1, 1.88, .96, stone, .93)
        stair.box(u, y + 1.32, side * 2.3, 1.2, .28, 1.19, trim, 1.22)
      }
    }
  }
  for (const r of [32, 47, 62, 77]) {
    const count = Math.floor(r * 1.17)
    const point = i => {
      const a = i * 2 * PI / count
      const radius = hillRadius(a, r)
      return [hillX + radius * cos(a), hillZ + radius * sin(a) / 1.15]
    }
    for (let i = 0; i < count; i++) {
      const [x, z] = point(i), [a, b] = point(i + 1)
      const u = (x + a) / 2, v = (z + b) / 2
      if ((u > hillX && Math.abs(v - hillZ) < 9) || random() < .19) continue
      if (Math.abs(u - bridge.junction) < 7 && v > bridge.z - 7 && v < hillZ) continue
      const h = summit - (r - 32) / 15 * 8.5
      if (height(u, v) > h + 1) continue
      const { box } = site(u, h, v, atan2(z - b, a - x))
      const w = hypot(x - a, z - b)
      const crest = random() < .25 ? -random() * 2.1 : random() * .5
      box(0, -9, 0, w + .27, 9 + crest, 1.71, stone, .91, true)
      box(0, crest, 0, w + .15, .34, 1.92, trim, 1.01)
      if (random() < .42) box(0, crest + .29, 0, w * random(), .13, 1.74, moss, 1, false)
      if (i % 3 === 0) box(-w * .42, -9, 0, 1.42, 9.44 + crest, 2.71, stone, 1)
    }
  }
}

function aqueduct({ site, random }) {
  const { box, arch } = site(bridge.x, 0, bridge.z)
  for (let i = 0; i <= bridge.arches; i++) {
    const x = i * bridge.span
    const base = Math.min(21, height(x + bridge.x, bridge.z) - 3)
    box(x, base, 0, 3.76, 24 - base, 4.5, stone, .97, true)
    box(x, 23.38, 0, 4.4, .9, 5.03, trim, 1.16)
    box(x, 24, 0, 3.76, 7.2, 4.5)
    box(x, 31.2, 0, 4.14, .83, 5.03, trim, 1.04)
    if (i === bridge.arches) break
    arch(x + 7, 24, 0, 5.14, 5.34, 4.48, .91, 31.2, 23)
    box(x + 7, 31.2, 0, 10.18, .83, 5.03, trim, 1.04)
    for (let j = 0; j < 7; j++) {
      if (random() < .24 || Math.abs(bridge.x + x + j * 2 - bridge.junction) < 3.5) continue
      box(x + j * 2, 32.02, 1.86, 2, .55 + random() * .52, .77)
    }
  }
  const descent = site(bridge.descent, 0, bridge.z)
  const length = bridge.end - bridge.descent
  for (let start = 0; start < length; start += bridge.span) {
    const low = aqueductHeight(bridge.descent + start + bridge.span)
    const crown = low - 1
    const center = start + bridge.span / 2
    if (crown > 5) {
      const rise = Math.min(4.9, crown - 5)
      descent.arch(center, crown - rise - .72, 0, 5.1, rise, 4.48, .66, crown)
      for (const edge of [-1, 1])
        descent.box(center + edge * 6.05, 0, 0, 1.92, crown, 4.5)
    }
    for (let i = 0; i < bridge.span * 2; i++) {
      const x = start + i * .5 + .25
      const h = aqueductHeight(bridge.descent + x)
      const base = crown > 5 ? crown : 0
      descent.box(x, base, 0, .5, h - .31 - base, 4.5)
      descent.box(x, h - .31, 0, .5, .31, bridge.halfWidth * 2, trim, .9 + random() * .18, false)
    }
  }
}

export function makeRegions(renderer, solids, compact, contacts) {
  village(solids, contacts)
  const highlands = builders(solids, 491, true)
  citadel(highlands)
  ramparts(highlands)
  aqueduct(highlands)
  highlands.finish()
  return regionalShadows(renderer, scene, compact)
}
