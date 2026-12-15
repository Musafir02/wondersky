import * as T from 'three'
import { scene, height, shader } from '../src/world.js'
import { mulberry32 } from '../src/core.js'
import { climb, descent, launch, lake } from './alpine.js'
import { builders, wood } from './masonry.js'

export function alpineScenery(solids) {
  const random = mulberry32(721)
  const { site, finish } = builders(solids, 42)
  const paint = []
  function mark(x, z, color, tall = false) {
    const y = height(x,z)
    const h = tall ? 2.55 : 1.38
    site(x, y, z).box(0, -.38, 0, .16, h + .38, .16, wood, 1.12)
    paint.push([x, y + h - .18, z, color])
  }
  for (const route of [climb, descent]) {
    for (let j = 1; j < route.length; j++) {
      const [x,z] = route[j-1], [a,b] = route[j]
      if (Math.min(x,a) < 52) continue
      const length = Math.hypot(a-x,b-z)
      const count = Math.ceil(length / 22)
      for (let i = 0; i < count; i++) {
        const t = (i + .35) / count
        mark(x + (a-x)*t - 2.2*(b-z)/length, z + (b-z)*t + 2.2*(a-x)/length,
          route === climb ? 0xff982d : 0x28e0d6)
      }
    }
  }
  // Set each board on the same grade used by the controller.
  for (let i = 0; i < 23; i++) {
    const x = launch[0] - 5.7 + i * .36
    site(x, height(x, launch[1]), launch[1]).box(0, -.12, 0, .352, .16, 5.8, wood, 1.1 + random() * .35, false, -.09)
  }
  // A pair of striped wind poles frames the takeoff and the landing zone.
  for (const side of [-1,1]) {
    mark(launch[0] + 2, launch[1] + 2.8*side, 0xff8325, true)
    mark(764, -664 + 10*side, 0xff8325, true)
  }
  finish()
  const bands = new T.InstancedMesh(new T.BoxGeometry(.19,.32,.19), new T.MeshBasicMaterial(), paint.length)
  paint.forEach(([x,y,z,color], i) => {
    bands.setMatrixAt(i, new T.Matrix4().makeTranslation(x,y,z))
    bands.setColorAt(i, new T.Color(color))
  })
  scene.add(bands)

  const ice = shader(`
    varying vec3 p, n;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      n=normalize(mat3(instanceMatrix)*normal);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    varying vec3 p, n;
    void main(){
      float grain=texture2D(cragMap,p.xz*.21+p.y*.17).g;
      vec3 N=normalize(n);
      float cap=smoothstep(.28,.84,N.y+grain*.2);
      vec3 ice=mix(vec3(.25,.73,.85),vec3(.86,.96,1.08),cap);
      gl_FragColor=vec4(air(ice*daylight(N,.77)*(.78+.33*grain),p),1.);
    }`)
  const floes = new T.InstancedMesh(new T.DodecahedronGeometry(1), ice, 110)
  const piece = new T.Object3D()
  let count = 0
  for (let i = 0; i < 110; i++) {
    const angle = random() * Math.PI * 2
    const r = .34 + .62 * random()
    const x = lake.x + lake.rx*r*Math.cos(angle), z = lake.z + lake.rz*r*Math.sin(angle)
    if (Math.abs(z - lake.z) < 11 || height(x,z) > lake.level - 1) continue
    const size = .6 + random() ** 3 * 6
    piece.position.set(x, lake.level - size*.11, z)
    piece.rotation.set(random()*.17, random()*6, random()*.16)
    piece.scale.set(size, size*.25, size*(.5 + .5*random()))
    piece.updateMatrix()
    floes.setMatrixAt(count++, piece.matrix)
  }
  floes.count = count
  scene.add(floes)
}
