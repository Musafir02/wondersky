import * as T from 'three'
import { height, scene, shader } from '../src/world.js'
import { builders, gold, enamel, lantern, coral, moss, glass, lime, slate, stone, trim, wood } from './masonry.js'
import { cabin } from './alpine.js'
import { houses, crossing, bridgeHeight } from './regions.js'

const { PI, sin, cos, hypot, atan2 } = Math

function cottage(site, smoke, x, z, width, depth, angle, floors) {
  const y = height(x, z)
  const { box, prism, world, solid } = site(x, y, z, angle)
  const eave = 3.12 * floors + .37, half = width / 2, end = depth / 2
  const peak = eave + half * .63
  box(0, -1, 0, width + .22, 1.62, depth + .22, stone, .81)
  box(0, .62, 0, width, 2.86, depth, lime, 1)
  if (floors === 2) box(0, 3.48, 0, width + .16, 3.12, depth + .16, lime, 1.05)
  solid(0, -1, 0, width, eave + 1, depth)
  prism([[-half, eave], [half, eave], [0, peak]], 0, depth, lime, 1.08)
  const slope = Math.atan(.63)
  const tile = x === -49 || x === -18 || x === cabin[0] ? enamel : slate
  const run = half + 1.16
  for (const side of [-1, 1]) {
    const pitch = -side * slope
    const roofY = peak - run * .315
    box(side * run / 2, roofY, 0, run / cos(slope) + .1, .2, depth + 2.9, tile, 1, false, pitch)
    for (const face of [-1, 1]) {
      box(side * run / 2, roofY - .24, face * (end + 1.38), run / cos(slope), .27, .19, wood, 1.43, false, pitch)
      box(side * (half - .14), .49, face * end, .31, eave - .47, .32, wood, .78)
    }
    for (let k = -end - 1.1; k < end + 1.25; k += 1.2)
      box(side * (half + .36), eave - .43, k, 1.5, .21, .18, wood, .87, false, pitch)
  }
  box(0, peak + .11, 0, .36, .19, depth + 3, tile, 1.2)
  for (const face of [-1, 1]) {
    const w = face * (end + .11)
    box(0, eave - .18, w, width + .36, .22, .26, wood)
    box(0, eave + 1.47, w, .19, peak - eave - 1.4, .19, wood)
    for (const side of [-1, 1]) {
      box(side * half * .48, eave, w, .17, half * .33, .22, wood)
      box(side * half * .73, eave + half * .127, w, half * .54, .15, .18, wood, 1, false, -side * slope)
      box(side * run / 2, peak - run * .315 - .075, face * (end + 1.48),
        run / cos(slope), .087, .08, trim, 1, false, -side * slope)
    }
    box(0, peak - .18, face * (end + 1.54), .43, .43, .14, gold, 1, false, PI / 4)
  }
  const chimney = [-half * .56, peak + 1.16, -end * .37]
  box(chimney[0], peak - half * .59, chimney[2], .96, 1.16 + half * .59, .91, stone, .95)
  box(...chimney, 1.17, .22, 1.12, trim, .78)
  if (floors === 2 || x === -33 || x === cabin[0]) smoke.push(world(...chimney))
  function window(frame, u, v, w, size = 1.23) {
    frame.box(u, v - .08, w, size + .22, 1.58, .22, wood, .55)
    frame.box(u, v, w + .12, size, 1.34, .055, glass)
    frame.box(u, v, w + .17, .073, 1.36, .083, wood, 1.38)
    frame.box(u, v + .72, w + .17, size, .067, .083, wood, 1.38)
    frame.box(u, v - .15, w + .12, size + .45, .11, .45, wood, 1.34)
    frame.box(u, v - .19, w + .39, size + .24, .22, .29, wood, 1.32)
    frame.box(u, v + .02, w + .39, size + .19, .12, .32, moss, 1.38)
    for (let i = -2; i <= 2; i++)
      frame.box(u + i * size * .21, v + .09, w + .48, .14, .14, .16, i % 2 ? coral : gold, 1, false, .63)
    for (const side of [-1, 1]) {
      const pos = u + side * (size / 2 + .32)
      frame.box(pos, v, w + .12, .38, 1.38, .086, enamel, .87)
      for (const k of [.22, 1.12]) frame.box(pos, v + k, w + .18, .4, .09, .05, wood, 1.21)
    }
  }
  for (let level = 0; level < floors; level++) {
    const base = level * 3.12
    for (const side of [-1, 1]) {
      const front = site(x, y, z, angle + (side === 1 ? 0 : PI))
      const flank = site(x, y, z, angle + side * PI / 2)
      front.box(0, base + .51, end, width + .26, .18, .39, wood, .8)
      flank.box(0, base + .51, half, depth + .26, .18, .39, wood, .8)
      for (const i of [-1, 1]) {
        window(front, i * width * .29, base + 1.32, end + .08)
        window(flank, i * depth * .25, base + 1.32, half + .08)
      }
      if (side === -1) continue
      front.box(0, base + .18, end + .16, 1.74, 2.65, .18, wood, .51)
      front.box(0, base + .2, end + .27, 1.38, 2.42, .16, wood, 1.29)
      front.box(0, base + 1.68, end + .36, .82, .68, .04, glass)
      front.box(.49, base + 1.21, end + .39, .11, .09, .13, trim)
    }
  }
  window(site(x, y, z, angle), 0, eave + .13, end, .84)
  const stack = site(x, y, z, angle + PI / 2)
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j < 11 - row; j++) {
      const u = (j - 5 + row / 2) * .263, v = row * .224 + .12
      const points = Array.from({ length: 8 }, (_, k) => [
        u + .134 * cos(k * PI / 4), v + .131 * sin(k * PI / 4),
      ])
      stack.prism(points, half + .53, .92 + .16 * sin(j * 2 + row), wood, 1.32 + .35 * sin(j + row))
    }
  }
  const roof = floors === 2 ? 3.31 : 2.96
  const porch = width - .54
  box(0, -.64, end + .87, porch, .88, 1.86, stone, .88)
  box(0, roof - .23, end + .87, porch + .36, .26, 2.1, floors === 2 ? wood : slate, .84)
  for (const side of [-1, 1]) {
    for (const i of [1.34, porch * .46]) {
      box(i * side, .21, end + 1.53, .21, roof - .26, .21, wood, 1.27, true)
      box(i * side, roof - .69, end + 1.53, 1.14, .14, .17, wood, .96, false, side * .73)
    }
  }
  if (floors === 2) {
    box(0, roof + .92, end + 1.77, porch, .14, .18, wood, 1.44)
    for (let u = -porch / 2; u <= porch / 2; u += .28)
      box(u, roof, end + 1.77, .13, .95, .13, wood, 1.1)
  }
}

function well(site, x, z) {
  const ground = height(x, z)
  const { box, solid } = site(x, ground, z)
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 14; i++) {
      const a = (i + .5 * j) * PI / 7
      const ring = site(x + sin(a), ground, z + cos(a), a)
      ring.box(0, j * .32 - .21, 0, .49, .318, j === 3 ? .56 : .44, trim, .81 + .2 * cos(i * j))
    }
  }
  solid(0, -.1, 0, 2.2, 1.1, 2.2)
  for (const side of [-1, 1]) {
    box(side * 1.04, .86, 0, .19, 2.45, .21, wood, 1.38)
    box(side * .79, 2.93, 0, 1.88, .16, 2.51, slate, 1, false, -side * .54)
    box(side * .79, 2.76, 1.2, 1.88, .18, .16, wood, 1.34, false, -side * .54)
  }
  box(0, 2.64, 0, 2.82, .19, .26, wood, 1.22)
  box(0, 1.82, 0, 2.77, .19, .18, wood, 1.45)
  box(0, .15, 0, .035, 1.72, .035, wood)
  box(1.36, 1.43, 0, .1, .58, .13, wood)
  box(1.48, 1.42, 0, .33, .1, .09, wood)
}

function bridge(site) {
  const { box, arch, prism, solid } = site(23, 0, crossing)
  for (const x of [-19.5, -6.5, 6.5, 19.5]) {
    const h = Math.abs(x) > 10 ? 1.15 : 1.55
    box(x, -5, 0, 2.62, h + 5, 4.22, stone, .94, true)
    box(x, h - .27, 0, 2.91, .36, 4.68, trim)
    box(x, h, 0, 2.62, bridgeHeight(x + 23) - h - .38, 4.22)
  }
  for (const x of [-13, 0, 13]) {
    const center = x === 0
    const top = center ? 5.52 : 3.53
    arch(x, center ? 1.53 : 1.12, 0, 5.21, center ? 3.14 : 1.8, 4.23, .53, top, 23)
    for (let i = -5; i < 5; i++) {
      const a = x + i * 1.05, b = a + 1.05
      prism([[a, top - .02], [b, top - .02], [b, bridgeHeight(b + 23) - .32], [a, bridgeHeight(a + 23) - .32]], 0, 4.22, stone)
    }
  }
  // The capstones and lamps sit directly over the bridge piers.
  for (const x of [-19.5, -6.5, 6.5, 19.5]) {
    const y = bridgeHeight(x + 23)
    for (const side of [-1, 1]) {
      const w = side * 2.1
      box(x, y - 2.41, w, .86, 3.35, .59, trim)
      box(x, y + .88, w, 1, .18, .82, gold)
      box(x, y + 1, w, .28, 1.16, .28, enamel)
      box(x, y + 2.11, w, .65, .15, .65, gold)
      box(x, y + 2.26, w, .49, .83, .49, lantern)
      for (const dx of [-.245, .245]) for (const dz of [-.245, .245])
        box(x + dx, y + 2.26, w + dz, .061, .83, .061, wood)
      box(x, y + 2.86, w, .54, .048, .54, wood)
      box(x, y + 3.09, w, .7, .14, .71, enamel)
      prism([[x-.41,y+3.22],[x+.41,y+3.22],[x,y+3.72]], w, .59, enamel)
      const edge = side * 2.46
      prism([[x-.37,y+.86],[x-.37,y-.83],[x,y-1.34],[x+.37,y-.83],[x+.37,y+.86]], edge, .06, enamel)
      box(x, y - .31, edge + side * .05, .36, .36, .06, gold, 1, false, PI / 4)
    }
  }
  for (let x = -26.5; x < 27; x++) {
    const y = bridgeHeight(23 + x)
    const tilt = Math.atan(-x / 81)
    box(x, y - .5, 0, 1.02 / cos(tilt), .5, 4.57, stone, 1.11, false, tilt)
    if (Math.abs(x) > 20) box(x, -3, 0, 1.01, y + 2.59, 4.15, stone)
    for (const side of [-1, 1]) {
      solid(x, y - .08, side * 2.1, 1, .74, .45)
      box(x, y - .08, side * 2.1, 1.02 / cos(tilt), .62, .34, stone, 1, false, tilt)
      box(x, y + .51, side * 2.1, 1 / cos(tilt), .15, .45, trim, 1.19, false, tilt)
    }
  }
}

function smokePlumes(origins) {
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const data = []
  origins.forEach((position, j) => {
    for (let i = 0; i < 16; i++) data.push(...position, i / 16 + j * .23)
  })
  geo.setAttribute('origin', new T.InstancedBufferAttribute(new Float32Array(data), 4))
  geo.instanceCount = data.length / 4
  const mat = shader(`
    attribute vec4 origin;
    varying vec2 st;
    varying float age;
    varying vec3 p;
    void main(){
      age=fract(clockTime*.106+origin.w);
      p=origin.xyz+vec3(5.*age*age,age*10.,sin(age*5.+clockTime*.6)*age);
      p+=vec3(position.xy*(1.+age*5.),0.)*mat3(viewMatrix);
      st=uv;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    varying vec2 st;
    varying float age;
    varying vec3 p;
    void main(){
      float a=(1.-smoothstep(.08,.5,length(st-.5)))*(1.-age)*.19;
      a*=texture2D(cragMap,st*.41+age*.6).r+.29;
      gl_FragColor=vec4(air(vec3(.83,.846,.86),p),a);
    }`, { transparent: true, depthWrite: false })
  const plume = new T.Mesh(geo, mat)
  plume.frustumCulled = false
  scene.add(plume)
}

export function village(solids, contacts) {
  const { site, finish } = builders(solids, 355)
  const smoke = []
  function chalet(x, z, width, depth, angle, floors) {
    contacts?.register(x, z, angle, width / 2 + .11, depth / 2 + .11, true)
    cottage(site, smoke, x, z, width, depth, angle, floors)
  }
  for (const home of houses) chalet(...home)
  well(site, -33, 51)
  chalet(...cabin, 12, 10, -1.13, 2)
  for (const [x, z, a, b] of [[-8, 72, -9, 91], [-24, 78, -38, 85], [-60, 72, -44, 81],
    [-72, 46, -65, 36], [-24, 30, -34, 26], [-49, 62, -39, 63], [-7, 38, -6, 50]]) {
    const n = Math.ceil(hypot(a - x, b - z) / 2.65)
    const step = hypot(a - x, b - z) / n
    const { box, solid } = site(x, 0, z, atan2(z - b, a - x))
    let last
    for (let i = 0; i <= n; i++) {
      const y = height(x + (a - x) * i / n, z + (b - z) * i / n)
      box(i * step, y - .22, 0, .17, 1.45, .17, wood, 1.16, true)
      if (i) {
        const bottom = Math.min(last, y) - .22
        solid((i - .5) * step, bottom, 0, step, Math.max(last, y) + 1.08 - bottom, .12)
      }
      if (i) for (const v of [.42, .96])
        box((i - .5) * step, (last + y) / 2 + v, 0, hypot(y - last, step), .12, .11, wood, 1.25, false, atan2(y - last, step))
      last = y
    }
  }
  bridge(site)
  finish()
  smokePlumes(smoke)
}
