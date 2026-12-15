import * as T from 'three'
import { height, scene } from '../src/world.js'
import { builders, stone, wood, trim, moss, slate, gold, coral } from './masonry.js'
import { trestle, offGround, causeway, forestWalk, ruinsWalk, homeWalk } from './blackpine.js'

// A single collision slab per span keeps the deck continuous at the plank seams.
function bridge({site, random}, {start, end, y, z}, timber) {
  const f = site(start, y, z)
  const length = end-start
  const material = timber ? wood : stone
  f.solid(length/2, -.58, 0, length, .58, 4.6)
  const step = timber ? .4 : 1
  for (let i=0; i<length/step; i++) {
    f.box((i+.5)*step,-.32,0,step-.012,.32,4.64+.19*random(),timber ? wood : trim, .88+.37*random(),false)
  }
  for (const side of [-1,1]) {
    f.box(length/2,-.83,side*1.86,length,.51,.46,material,1,false)
    for (let x=0; x<=length; x+=4) {
      const w = side*2.1
      if (!timber && random() < .26) continue
      f.box(x,-.78,w,.3,1.94,.32,material,1.1)
      f.box(x,1.16,w,.42,.14,.44,trim)
      if (x === length || (!timber && random()<.44)) continue
      if (timber) {
        for (const h of [.45,.96]) f.box(x+2,h,w,4,.13,.17,wood,1.34)
      } else f.box(x+2,-.1,w,4,.56,.44,stone)
    }
  }
  if (!timber) {
    for (let x=0;x<length;x+=6) f.box(x+3,-8,0,6,7.66,4.1,stone,.87)
    return
  }
  for (let x=4;x<length;x+=8) {
    const low = Math.min(-1,height(x+start,z)-y-5)
    f.box(x,-1.38,0,.83,.56,6.1,wood)
    for (const side of [-1,1]) {
      f.box(x,low,side*1.94,.69,-1-low,.64,wood)
      for (let h=-8; h>low-1; h-=7) {
        f.box(x,h,0,.49,.38,5.32,wood)
        if (x+8 < length) {
          for (const sign of [-1,1]) f.box(x+4,h+3.28,side*(2.35+sign*.13),
            10.45,.32,.23,wood,1.2,false,sign*.702)
        }
      }
    }
  }
}

function sanctuary({site, random}) {
  const stair = site(320,32,82)
  for (let i=0;i<64;i++) {
    const u = i*.5+.25
    stair.box(u,i*.25-.13,0,.5,.37,6.2,trim,.93+random()*.18,false)
    if (i%4===0) for (const side of [-1,1]) {
      stair.box(u,i*.25-1,side*3.25,2.06,1.76,.68,stone,1,true,.464)
      if (i%16===0) stair.box(u,i*.25-.6,side*3.25,1,2.1,1,trim)
    }
  }
  const f = site(374,48,82,-Math.PI/2)
  f.box(0,-1,0,20,1.05,18,stone)
  for (const w of [7,0,-7]) for (const u of [-8,-4,-1.95,1.95,4,8]) {
    if (w===0 && Math.abs(u)<8) continue
    f.box(u,0,w,1.49,.6,1.49,trim,1.22)
    f.box(u,.6,w,1.18,.31,1.18,stone)
    f.box(u,.91,w,1,7,1,trim,1.1)
    f.box(u,7.91,w,1.28,.4,1.28,trim)
    f.box(u,8.31,w,1.64,.55,1.64,trim,1.3)
  }
  f.box(0,8.86,0,19,1,16.2,stone)
  f.box(0,9.86,0,20,.46,17,trim,1.3)
  f.prism([[-10,10.32],[10,10.32],[0,14.32]],0,16.9,slate)
  for (const side of [-1,1]) {
    f.box(side*5.04,12.12,0,11.3,.48,17.8,trim,1.19,false,-side*.38)
    const x = side*6
    f.box(x,2.95,7.48,2.23,5.98,.11,coral,1,false)
    for (const sign of [-1,1]) f.box(x+sign*.91,3,7.56,.09,5.88,.04,gold,1,false)
    f.box(x,4.81,7.58,.95,.95,.04,gold,1,false,.785)
  }
  for (let i=0;i<13;i++) f.box((i-6)*1.43,9,8.22,.49,.64,.31,trim,1.22,false)
  for (let i=0;i<8;i++) f.box(0,11.85,8.53,2.45,.12,.2,gold,1,false,i*Math.PI/8)
  f.box(0,11.29,8.66,1.16,1.16,.22,gold,1,false,.785)
  f.box(0,.05,0,3,1.2,3,stone)
  f.box(0,1.25,0,3.4,.31,3.4,trim)
  f.box(0,1.56,0,1.87,3,1.87,gold,1,false,.785)
}

// Submerged walls recede in staggered rows around an open swimming lane.
function cloister({site, random}) {
  function arcade(x,z,a,count,h,broken) {
    const f = site(x,0,z,a)
    for (let i=0;i<=count;i++) {
      const u = (i-count/2)*10
      const ruin = broken && (i === 0 || i === count)
      const top = ruin ? h*random() : h
      f.box(u,-7,0,2.03,7+top,2.31,stone,.92)
      f.box(u,top-.25,0,2.47,.48,2.72,trim,1.15)
      if (ruin || (broken && i === count-1) || i===count) continue
      f.arch(u+5,h,0,4,3.74,1.63,.64,h+4.62)
      f.box(u+5,h+4.62,0,10.1,.47,2.1,trim,1.18)
      for (let j=0;j<7;j++) {
        const w = u+(j+.5)*1.43
        const rise = Math.floor(3*random())*.41
        if (rise) f.box(w,h+5.09,0,1.42,rise,1.61,stone)
        if (random()<.56) f.box(w,h+5.07+rise,0,1.44,.17,1.8,moss,1.26,false)
        if (random()<.42) f.box(w,h+4,1.08,.27,1.6,.19,moss,.97,false,.14)
      }
    }
  }
  arcade(356,215,0,3,2.85,false)
  arcade(356,232,0,5,1.25,true)
  arcade(356,272,0,3,6.78,false)
  arcade(327,268,Math.PI/2,5,3,true)
  arcade(395,261,Math.PI/2,6,2.64,true)
  arcade(284,270,0,5,3.55,true)
  arcade(260,239,0,4,.76,true)
  arcade(310,214,.48,3,1.52,true)
  arcade(389,293,-.2,4,.66,true)
  const tower = site(370,0,265)
  tower.box(0,-7,0,9.4,10,9.4,stone)
  tower.box(0,3,0,9.83,.63,9.83,trim)
  tower.box(0,3.63,0,8,16.37,8,stone,1.13)
  for (const y of [10,19.4,27.6]) tower.box(0,y,0,8.9,.61,8.9,trim,1.2)
  for (let i=0;i<4;i++) {
    const a = i*Math.PI/2
    const f = site(370+3.31*Math.sin(a),0,265+3.31*Math.cos(a),a)
    f.box(-3.31,3.5,0,1.49,24.1,1.49,trim,1.07)
    f.arch(0,24.2,0,2.56,2.5,1.34,.55,27.6)
    for (const y of [5.37,13]) {
      f.box(0,y,.71,.74,3.5,.17,slate,.33,false)
      f.box(0,y-.22,.78,1.22,.26,.34,trim,1.26,false)
    }
  }
  tower.box(0,28.21,0,9.56,.7,9.56,slate)
  for (let i=0;i<14;i++) {
    const size = 9-.58*i
    tower.box(0,28.91+.46*i,0,size,.46,size,trim,1.24,false)
  }
  tower.box(0,35.35,0,.46,2.2,.46,gold,1,false)
  // Revolved bronze bell, with a flared rim and a hanging clapper.
  const profile = [[.12,4],[.36,4],[.4,3.57],[1,3.32],[1.19,2.2],[1.5,1.4],
    [1.89,.92],[1.89,.7],[1.65,.7],[1,2.2],[.92,2.98],[.1,3.18],[.1,.49],[.32,.33],[.1,.03]]
  const bell = new T.Mesh(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),24),
    new T.MeshStandardMaterial({ color: 0xffaf44, roughness: .56, side: T.DoubleSide }))
  bell.position.set(370,21,265)
  scene.add(bell)
  tower.box(0,25,0,1,.61,7,wood)
}

export function eastScenery(solids) {
  const b = builders(solids,972,true)
  bridge(b,trestle,true)
  bridge(b,causeway,false)
  sanctuary(b)
  cloister(b)
  for (const leg of [forestWalk,ruinsWalk,homeWalk]) {
    for (let i=1;i<leg.length;i++) {
      const [x,z,h] = leg[i-1], [a,c,k] = leg[i]
      if (h === undefined || k === undefined || offGround(leg[i-1],leg[i]) || (x===320 && z===82)) continue
      const d = Math.hypot(a-x,c-z)
      for (let u=5;u<d;u+=15) {
        const px=x+((a-x)*u-(c-z)*2.4)/d, pz=z+((c-z)*u+(a-x)*2.4)/d
        const f = b.site(px,height(px,pz),pz)
        f.box(0,-.44,0,.24,1.62,.24,wood,1,false)
        f.box(0,1.18,0,.29,.48,.29,leg===homeWalk?gold:coral,1,false)
        f.box(0,1.66,0,.3,.08,.3,trim,1.4,false)
      }
    }
  }
  b.finish()
}
