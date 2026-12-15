import { clamp, lerp, mulberry32 } from '../src/core.js'

const { abs, sin, cos, hypot, max } = Math
export const trestle = { start: 220, end: 300, z: 82, y: 32 }
export const causeway = { start: 188, end: 344, z: 256, y: .85 }
export const temple = [361, 82, 48]
export const belfry = [356, 256, 1.2]
export const beach = [356, 190, 1.4]

export function onBridge(a,b) {
  return [trestle,causeway].some(({start,end,z}) =>
    a[1] === z && b[1] === z && Math.min(a[0],b[0]) >= start && Math.max(a[0],b[0]) <= end)
}
export const swimLeg = (a,b) => a === beach && b === belfry
export const offGround = (a,b) => onBridge(a,b) || swimLeg(a,b)

export const forestWalk = [
  [-34,56], [23,56], [52,56,1.8], [77,64,4], [105,82,8], [126,65,11],
  [151,52,15], [175,73,21], [197,82,29], [220,82,32], [260,82,32],
  [300,82,32], [320,82,32], [352,82,48], temple,
]
export const ruinsWalk = [
  temple, [361,105,48], [388,120,39], [412,144,27], [393,164,16],
  [367,153,10], [356,175,5], beach, belfry,
]
export const homeWalk = [
  belfry, [344,256,.85], [302,256,.85], [242,256,.85], [188,256,.85],
  [168,244,4], [144,224,8], [145,192,12], [120,169,8], [103,144,5],
  [76,125,3], [64,89,2], [52,56,1.8], [23,56], [-34,56],
]
export const eastLegs = [forestWalk, ruinsWalk, homeWalk]
export const inForest = (x,z) => x > 94 && x < 453 && z > 17 && z < 150
export const inRuins = (x,z) => hypot((x-312)/150,(z-254)/102) < 1

function smooth(a,b,x) {
  const t = clamp((x-a)/(b-a), 0, 1)
  return t*t*(3-2*t)
}

const islets = [[225,208,12], [292,215,9], [305,292,16], [411,235,13], [388,304,10], [254,283,6]]
export function sculptBlackpine(field) {
  for (let z = -8; z <= 396; z++) {
    for (let x = 115; x <= 533; x++) {
      const index = (z+1024)*2049+x+1024
      const grain = sin(x*.15+z*.17) + .6*cos(z*.33-x*.08) + .27*sin(x*.55+z*.34)
      const rim = hypot((x-312)/182, (z-203)/158)
      const ridge = 39+8*sin(x*.053+z*.028)+3*grain+10*cos(z*.081)
      let y = lerp(field[index]/64, ridge, 1-smooth(.73,1.16,rim))
      // A tidal inlet cuts through the forest below the timber trestle.
      const channel = abs(x - 260 - 7*sin((z-82)*.065)) + grain
      const inlet = smooth(34,72,z)*(1-smooth(171,194,z))
      y = lerp(y, -4+grain+37*smooth(13,39,channel), inlet*(1-smooth(36,58,channel)))
      const basin = hypot((x-310)/140,(z-257)/89)+grain*.034
      y = lerp(y,-4.8+grain*.86,1-smooth(.89,1.34,basin))
      for (const [a,b,r] of islets) {
        const d = hypot(x-a,z-b)+grain
        if (d < r+6) y = max(y, 2+grain*.52-7*smooth(.45*r,r+6,d))
      }
      const plaza = hypot((x-361)*.88,z-259)+grain
      y = lerp(y,1.2,1-smooth(16,24,plaza))
      const ledge = hypot(x-368,z-82)
      y = lerp(y,48,1-smooth(25,49,ledge))
      field[index] = Math.round(64*y)
    }
  }
}

export function clearEast(x,z) {
  return (x > 195 && x < 327 && abs(z-82)<10) ||
    (x > 316 && x < 389 && z > 66 && z < 116) ||
    (x > 178 && x < 402 && abs(z-256)<12) ||
    (abs(x-356)<20 && z>164 && z<283)
}

export function plantBlackpine(planted, height, clear) {
  const random = mulberry32(669)
  for (let x = 98; x < 460; x += 4) {
    for (let z = 12; z < 205; z += 4) {
      const a = x + 4*random(), b = z + 4*random()
      const h = height(a,b)
      if (h < 1 || h > 88 || clear(a,b) || random() < .2) continue
      const gap = b > 107 && a > 315 && a < 393
      const age = random()
      const seed = random()
      const grove = Math.sin(a * .084 + Math.sin(b * .12)) * Math.cos(b * .096 - a * .035)
      if (grove < -.54 && seed < (-.54 - grove) * 2.5) continue
      const mature = 10 + 13 * age + 4 * grove
      const size = gap ? 3 + age * 4 : mature * (grove < -.24 ? .68 : 1)
      planted.push(a, b, size, seed)
    }
  }
  for (const [x,z,r] of islets) {
    for (let i=0; i<6; i++) {
      const a = x+(random()-.5)*r, b = z+(random()-.5)*r
      if (height(a,b) > .45) planted.push(a,b,4+10*random(),random())
    }
  }
}

export function drawBlackpine(ctx) {
  ctx.fillStyle = '#234e3b'
  ctx.beginPath()
  ctx.ellipse(279,92,173,65,0,0,2*Math.PI)
  ctx.fill()
  ctx.fillStyle = '#308e97'
  ctx.beginPath()
  ctx.ellipse(310,257,140,89,0,0,2*Math.PI)
  ctx.fill()
  ctx.fillRect(248,69,25,120)
  ctx.fillStyle = '#799454'
  for (const [x,z,r] of [...islets,[361,259,18]]) {
    ctx.beginPath()
    ctx.arc(x,z,r,0,2*Math.PI)
    ctx.fill()
  }
  for (const leg of eastLegs) {
    ctx.strokeStyle = leg === homeWalk ? '#ffe1a4' : '#ff8b78'
    ctx.beginPath()
    for (const [x,z] of leg.slice(leg === forestWalk ? 2 : 0)) ctx.lineTo(x,z)
    ctx.stroke()
  }
  ctx.fillStyle = '#f6e2c1'
  ctx.fillRect(364,74,17,16)
  ctx.fillRect(364,262,9,9)
}
