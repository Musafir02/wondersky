import * as T from 'three'
import { height, scene, uniforms } from '../src/world.js'
import { builders, stone, trim, lime, glass, wood, enamel, gold, coral, slate, lantern } from './masonry.js'
import { mill, beacon, garden } from './sights.js'

const { PI, sin, cos } = Math

function tower(site, solids, point, contacts) {
  const { x, z } = point
  const y = height(x, z)
  const sea = point === beacon
  const angle = sea ? -2.55 : .48
  const { drum } = site(x, y, z, angle)
  const top = sea ? 18 : 16
  const r = sea ? 3.6 : 4.35
  solids.push({ x, z, r, bottom: y - 1, top: y + top })
  contacts.register(x, z, angle, r, r, false)
  drum(-1.5, 3.5, r + .4, r, stone)
  drum(2, .33, r + .29, r + .29, trim)
  drum(2.33, top - 2.33, r, 2.77, lime)
  drum(top - .74, .8, 2.8, 3.8, sea ? coral : wood)
  drum(top, .33, 4.24, 4.24, trim)
  if (sea) {
    for (const level of [5, 11]) {
      const width = r - (r - 2.77) * (level - 2.33) / (top - 2.33)
      drum(level, 2, width + .06, width, coral)
    }
    drum(top + .33, 1, 2.53, 2.53, enamel)
    drum(top + 1.33, 3.23, 2, 2, lantern)
  } else {
    drum(5, .35, 5.34, 5.34, wood)
    drum(top + .33, 4.2, 3.48, 3.18, wood)
  }
  drum(top + 4.53, .28, 4.37, 4.37, gold)
  drum(top + 4.81, 1.52, 4.46, 2.66, sea ? slate : enamel)
  drum(top + 6.33, 4.25, 2.66, .17, sea ? slate : enamel)
  drum(top + 10.58, 1.72, .18, .13, gold)
  const front = site(x,y,z,angle)
  front.box(1.19, top + 11.22, 0, 2.4, .94, .09, sea ? enamel : coral)
  front.box(0, 0, r + .26, 2.26, 3.6, .32, wood)
  front.box(0, .05, r + .46, 1.73, 3.18, .17, enamel)
  front.box(0, 1.95, r + .59, .67, .67, .08, lantern, 1, false, .785)
  for (let i = 0; i < 16; i++) {
    const frame = site(x,y,z,angle + i * PI / 8)
    const rail = sea ? top + .33 : 5.35
    const edge = sea ? 4 : 5.12
    frame.box(0,rail,edge,.13,1.14,.13,wood)
    frame.box(0,rail+1,edge,edge*.41,.15,.17,gold)
    if (i % 2) continue
    frame.box(0,top+.33,sea ? 2.28 : 3.34,.24,4.24,.24,sea ? enamel : wood)
    if (!sea) frame.box(0,2.24,4.09,.24,2.85,.25,wood)
    for (const h of [8.65,top-4.1]) {
      const width = r - (r - 2.77) * (h - 2.33) / (top - 2.33)
      frame.box(0,h,width,.94,1.92,.19,wood)
      frame.box(0,h+.15,width+.11,.64,1.58,.05,glass)
      frame.box(0,h-.1,width,1.22,.19,.43,trim)
    }
  }
  return { y, angle }
}

function turningSails(y, angle) {
  const wheel = builders([], 49)
  for (let k = 0; k < 4; k++) {
    const a = k * PI / 2
    const { box } = wheel.site(0,0,0)
    function plank(x, h, z, w, length, depth, material) {
      box(x*cos(a)-h*sin(a), x*sin(a)+h*cos(a)-length/2, z, w,length,depth,material,1,false,a)
    }
    plank(0,5.2,0,.33,10.4,.32,wood)
    plank(1.06,6.57,-.09,2.04,7.35,.11,trim)
    plank(2.1,6.58,0,.11,7.56,.17,wood)
    for (let j = 0; j < 8; j++) plank(1.05,3+j,0,2.16,.082,.14,wood)
    plank(1.06,9.39,.03,1.95,.67,.06,coral)
    plank(1.06,8.67,.03,1.95,.18,.06,gold)
  }
  const hub = wheel.site(0,0,0)
  hub.box(0,-.69,-.68,1.38,1.38,2.26,wood)
  hub.box(0,-.52,.51,1.04,1.04,.24,gold,1,false,.785)
  const rotor = wheel.finish(true)
  rotor.position.set(mill.x + 4.95*sin(angle),y+18.13,mill.z + 4.95*cos(angle))
  rotor.rotation.order = 'YXZ'
  rotor.rotation.y = angle
  return rotor
}

function sunGarden(site, solids) {
  const { x, z } = garden
  const y = height(x,z)
  const angle = .98
  const frame = site(x,y,z,angle)
  for (const side of [-1,1]) {
    const u = side*4.7
    frame.box(u,-1,0,1.78,1.94,1.78,stone)
    frame.box(u,.93,0,1.18,5.4,1.18,trim)
    frame.box(u,6.33,0,1.56,.38,1.56,gold)
    frame.box(u,6.71,0,1.29,1.29,1.29,enamel,1,false,PI/4)
    frame.solid(u,-1,0,1.55,7.8,1.55)
  }
  // A passable circular gate with gold rays around the rim.
  for (let i = -13; i <= 13; i++) {
    const a = i * PI/16, u = sin(a), v = cos(a)
    frame.box(4.73*u,4.45+4.73*v,0,.99,.58,.69,i%2 ? stone : trim,1,false,-a)
    frame.box(4.37*u,4.67+4.37*v,0,.91,.15,.77,gold,1,false,-a)
    if (i % 2 === 0) {
      const len = i % 4 === 0 ? 1.69 : .88
      frame.box((5+len/2)*u,4.74+(5+len/2)*v-len/2,0,.27,len,.31,gold,1,false,-a)
      frame.box(4.74*u,4.5+4.74*v,0,.48,.48,.94,enamel,1,false,.785-a)
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = i * PI/5 + angle + .31
    const px = x + 9*sin(a), pz = z + 9*cos(a), bottom = height(px,pz)
    const post = site(px,bottom,pz,a)
    post.drum(-.45,1.5,.58,.38,stone,8)
    post.drum(1.05,.17,.49,.49,gold,8)
    post.box(0,1.23,0,.54,.54,.54,lantern,1,false,.785)
    solids.push({x:px,z:pz,r:.47,bottom:bottom-.4,top:bottom+1.88})
  }
  const star = builders([], 57)
  const { box } = star.site(0,0,0)
  for (let i = 0; i < 4; i++) box(0,-.08,0,3.6,.16,.18,gold,1,false,i*PI/4)
  box(0,-.8,0,1.6,1.6,.56,gold,1,false,.785)
  box(0,-.58,0,1.16,1.16,.72,lantern,1,false,.785)
  const gem = star.finish(true)
  gem.position.set(x,y+5.45,z)
  gem.rotation.y = angle
  return gem
}

function sailboat(solids, x, z, angle, cloth) {
  const boat = builders(solids, 395)
  const { box, prism } = boat.site(0,0,0)
  prism([[-4,-.48],[3.1,-.48],[5.55,1.54],[3.2,1],[-4.75,1.1]],0,2.91,wood)
  box(-.56,1,0,8.47,.17,3.16,trim)
  box(0,1,0,.21,9.56,.21,wood)
  box(.84,9.83,0,1.75,.67,.086,cloth)
  prism([[-4.12,2.04],[-.17,2.04],[-.17,9.68]],0,.08,trim)
  prism([[.17,2.04],[4,2.04],[.17,8.43]],0,.08,cloth)
  prism([[-3.73,2.46],[-.43,2.46],[-.43,3.12],[-3.34,3.12]],0,.11,cloth)
  box(-1.41,4.28,0,1.12,1.12,.14,gold,1,false,PI/4)
  boat.site(x,0,z,angle).solid(0,-1,0,8.6,2.12,2.92)
  const hull = boat.finish(true)
  hull.position.set(x,0,z)
  hull.rotation.order = 'YXZ'
  hull.rotation.y = angle
  return hull
}

function lighthouseBeam() {
  const beam = new T.Mesh(
    new T.ConeGeometry(10, 94, 32, 1, true).translate(0, -47, 0).rotateZ(PI/2),
    new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `
        varying float travel;
        void main(){
          travel=position.x/94.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform vec4 skyState;
        varying float travel;
        void main(){
          float halo=.39*(1.-skyState.x)*pow(1.-clamp(travel,0.,1.),2.);
          gl_FragColor=vec4(1.,.85,.47,halo);
        }`,
    }),
  )
  beam.position.set(beacon.x, height(beacon.x,beacon.z)+21, beacon.z)
  beam.layers.set(1)
  scene.add(beam)
  return beam
}

export function landmarks(solids, contacts) {
  const buildings = builders(solids, 847)
  const { y, angle } = tower(buildings.site, solids, mill, contacts)
  tower(buildings.site, solids, beacon, contacts)
  const rotor = turningSails(y, angle)
  const gem = sunGarden(buildings.site, solids)
  buildings.finish()
  const beam = lighthouseBeam()
  const fleet = [sailboat(solids,-12,286,.8,coral), sailboat(solids,-101,334,-.63,enamel)]
  const center = gem.position.y
  return time => {
    beam.visible = uniforms.skyState.value.x < .995
    beam.rotation.y = time*.51
    fleet.forEach((hull,i) => {
      hull.position.y = .09*sin(time*1.51+i)
      hull.rotation.x = .047*sin(time*1.22+i)
      hull.rotation.z = .026*cos(time*1.14+i)
    })
    rotor.rotation.z = .57 - time*.32
    gem.rotation.y = .98 + time*.48
    gem.position.y = center + .24*sin(time*1.4)
  }
}
