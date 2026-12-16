import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { scene, height, shader, stoneSurface } from '../src/world.js'
import { mulberry32, lerp } from '../src/core.js'
import { gorgeX, gorgeZ, bridgeZ, deck, caveFloor, caveWidth, lip, streamCenter, streamWidth } from './gorge-terrain.js'
import { waterfall } from './waterfall.js'

const { sin, cos, abs, PI, sqrt } = Math
const ground = (x, z) => height(x + gorgeX, z + gorgeZ)

function stoneMaterial(instanced, masonry = false) {
  return shader(`
    varying vec3 p,n;
    varying float variation;
    void main(){
      ${instanced ? `
        p=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        n=normalize(mat3(instanceMatrix)*(normal/vec3(
          dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
          dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),
          dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));
        variation=instanceColor.r;
      ` : `
        p=(modelMatrix*vec4(position,1.)).xyz;
        n=normal;
        variation=1.;
      `}
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    ${stoneSurface}
    varying vec3 p,n;
    varying float variation;
    void main(){
      if(mirrorPass>.5 && p.y<0.)discard;
      vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
      vec3 w=pow(abs(N),vec3(4.));
      w/=max(.001,w.x+w.y+w.z);
      vec3 q=p-vec3(${gorgeX}.0,0.,${gorgeZ}.0);
      vec3 uv=p*${masonry ? '.42' : '.15'};
      vec3 tex=stoneColor(uv,w);
      float grain=texture2D(cragMap,(p.xz+p.y*vec2(.33,.79))*.27).r;
      float moss=smoothstep(.46,.69,grain+.23*N.y);
      float strata=texture2D(cragMap,vec2(p.x*.052+p.z*.034,p.y*.29+p.x*.054)).g;
      vec3 stone=tex*(.92+.15*smoothstep(.38,.48,grain))*variation;
      stone*=.91+.16*smoothstep(.36,.51,strata);
      stone*=mix(${masonry ? 'vec3(1.48,1.21,.92)' : 'vec3(.84,1.,1.12)'},vec3(.46,.62,.31),moss*.72);
      float dampness=1.-smoothstep(.2,3.6,p.y+grain);
      if(q.z<0. && abs(q.x)<18.) dampness=max(dampness,1.-smoothstep(.1,1.8,abs(p.y-${lip}.0)));
      stone*=1.-.35*dampness;
      float cave=(1.-smoothstep(-6.,1.,q.z))*(1.-smoothstep(6.,9.,abs(q.x)))*(1.-smoothstep(9.,14.,p.y));
      vec3 light=daylight(N,.85)*mix(.65,1.,smoothstep(-.85,.32,N.y));
      light=mix(light,vec3(.24,.35,.41)*(.73+.46*max(0.,N.z)+.22*N.y),cave);
      light+=cave*vec3(.22,.33,.34)*exp(-.28*distance(q,vec3(1.,3.,-16.)));
      #ifdef PLAYER
        light*=1.-.48*shade(p);
      #endif
      gl_FragColor=vec4(air(stone*light,p),1.);
    }`, { side: T.DoubleSide, defines: { PLAYER: 1 } })
}

function surface(group, material, cols, rows, point) {
  const geometry = new T.PlaneGeometry(1, 1, cols, rows)
  const pos = geometry.attributes.position
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) pos.setXYZ(j * (cols + 1) + i, ...point(i / cols, j / rows))
  geometry.computeVertexNormals()
  group.add(new T.Mesh(geometry, material))
}

function cavern(group, random) {
  const stone = stoneMaterial(false)
  function roof(u, depth) {
    const x = (2 * u - 1) * caveWidth(depth)
    const arch = Math.pow(Math.max(0, 4 * u * (1 - u)), .36)
    const rib = .37 * sin(2 * x + .6 * depth) + .43 * cos(.93 * depth - x)
    return [x, .35 + arch * (7.2 + rib + .9 * sin(depth * .54)), -depth]
  }
  surface(group, stone, 42, 48, (u, t) => roof(u, 22 * t))
  surface(group, stone, 42, 44, (u, t) => {
    const d = t * 22
    const x = (2 * u - 1) * (caveWidth(d) + .18)
    return [x, lerp(ground(x, 0), caveFloor(x, d), Math.min(1, d)), -d]
  })
  surface(group, stone, 42, 12, (u, v) => {
    const [x, y] = roof(u, 22)
    return [x, lerp(y, 0, v), -22 - random() * .6 * sin(PI * v)]
  })
  surface(group, stone, 42, 45, (u, v) => {
    const x = (u * 2 - 1) * 7
    const y = lerp(ground(x, -1), roof(u, 0)[1], v)
    const relief = sin(PI * v) * sin(PI * u) * (1.3 + sin(1.63 * x) + .6 * random())
    return [x, y, v - 1 + relief]
  })
}

function instances(group, geometry, material) {
  const items = []
  const transform = new T.Object3D()
  return {
    place(x, y, z, w, h, d, tint, roll = 0, yaw = 0, pitch = 0) {
      transform.position.set(x, y, z)
      transform.scale.set(w, h, d)
      transform.rotation.set(pitch, yaw, roll)
      transform.updateMatrix()
      items.push([transform.matrix.clone(), tint])
    },
    finish() {
      const mesh = new T.InstancedMesh(geometry, material, items.length)
      items.forEach(([matrix, tint], i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, new T.Color(tint, tint, tint))
      })
      group.add(mesh)
    }
  }
}

function crags(group, random, solids) {
  const cliff = stoneMaterial(false)
  for (const side of [-1, 1]) {
    surface(group, cliff, 96, 82, (u, v) => {
      const x = 7.8 + u * 31
      const y = (1 - v) * (51 + 4 * sin(x * .65 + side) + 2 * cos(x * 1.5)) - 1
      const fault = x + side * .076 * y + .48 * sin(.37 * y + .32 * x) + .2 * random()
      const ledge = sin(.43 * y + .19 * x) + .55 * sin(y * 1.46 + x * .4)
      const ridge = 2.1 * abs(sin(fault * .69)) + .83 * sin(fault * 2.23) + 1.2 * cos(fault * .31)
      const relief = 2.6 + ridge + .92 * ledge + random() * .72 + Math.max(0, x - 19) * .32
      const z = lerp(-3, relief, Math.min(1, v * 11, u * 18, (1 - u) * 9))
      return [side * x, y, z]
    })
    for (let x = 10; x <= 37; x += 2) {
      const z = 3.1 + Math.max(0, x - 19) * .32
      solids.push({ x: gorgeX + side * x, z: gorgeZ + z, r: 2.65, top: 46 })
    }
  }
  const shape = new T.DodecahedronGeometry(1, 2)
  const pos = shape.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const fracture = 1 + .09 * sin(x * 8 + y * 3) * cos(z * 7) + .04 * sin(y * 14 + z * 3)
    pos.setXYZ(i, x * fracture, Math.min(.77 + x * .19, y * fracture), z * fracture)
  }
  shape.deleteAttribute('normal')
  shape.deleteAttribute('uv')
  const shapeWithNormals = mergeVertices(shape)
  shapeWithNormals.computeVertexNormals()
  const rock = instances(group, shapeWithNormals, stoneMaterial(true))
  for (const side of [-1, 1]) {
    for (let i = 0; i < 145; i++) {
      const z = 4 + random() * 29
      const x = side * (16 + random() * 14)
      const r = .18 + random() ** 3 * 2.4
      const y = ground(x, z)
      if (y < -1.3 || (abs(x) > 20 && abs(x) < 24)) continue
      rock.place(x, y, z, r, r * .81, r * 1.25, .85 + .35 * random(), random() * .45, random() * PI)
      if (r > .7) solids.push({ x: x + gorgeX, z: z + gorgeZ, r: r * .89, top: y + r * .65 })
    }
    for (let i = 0; i < 57; i++) {
      const d = random() * 21
      const x = side * (caveWidth(d) - .3)
      rock.place(x, 1 + random() * 3, -d, .5 + random() * .56, .8 + 2 * random(), 1.3, .72 + .3 * random(), .12, random())
    }
  }
  let top = caveFloor(1, 17)
  for (const size of [.92, .69, .53, .36, .21]) {
    rock.place(.94 + .1 * random(), top + size * .19, -17, size, size * .48, size * .8,
      1.7, .06, random() * 3)
    top += size * .66
  }
  solids.push({ x: gorgeX + 1, z: gorgeZ - 17, top, r: .75 })
  for (let i = 0; i < 85; i++) {
    const d = 2 + random() * 19
    const x = (random() - .5) * caveWidth(d) * 1.5
    const r = .06 + random() ** 3 * .33
    rock.place(x, caveFloor(x, d), -d, r, r * .4, r * .89, .74 + random() * .51, .1, random() * 4)
  }
  for (let i = 0; i < 470; i++) {
    const x = (random() - .5) * 54, z = 31 + random() * 44
    const y = ground(x, z)
    if (y < -.8 || y > 1.45) continue
    const r = .07 + random() ** 3 * .67
    rock.place(x, y - .07, z, r, r * .84, r * 1.45, .83 + random() * .38, .18, random() * PI)
  }
  const upstream = mulberry32(204)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 235; i++) {
      const z = -1.4 - upstream() * 43
      const x = streamCenter(z) + side * (streamWidth(z) + upstream() * 5 - 1.9)
      const r = .12 + upstream() ** 4 * 1.85
      const y = ground(x, z)
      if (y > lip + 2.8) continue
      rock.place(x, y, z, r * 1.35, r * .95, r, .75 + upstream() * .37, .3 * upstream(), upstream() * PI)
      if (r > .78) solids.push({ x: gorgeX + x, z: gorgeZ + z, r, top: y + r * .7 })
    }
  }
  const stones = [[-4.3,-1.3,1.5],[3.5,-1.1,1.24],[-8.8,-1.5,2.4],
    [8.6,-1.6,2.1],[1.8,-10,1.5],[-2,-19,1.24],[5,-29,1.6]]
  for (const [x, z, r] of stones) {
    rock.place(x, lip - .82, z, r, r, 1.45 * r, .84, .25, .32)
    solids.push({ x: gorgeX + x, z: gorgeZ + z, r: .85 * r, top: lip + r * .8 - .82 })
  }
  rock.finish()
  return stones
}

function brokenBridge(group, random, solids) {
  const blocks = instances(group, new RoundedBoxGeometry(1, 1, 1, 1, .04), stoneMaterial(true, true))
  for (const side of [-1, 1]) {
    function block(x, y, z, w, h, d, roll = 0, yaw = 0) {
      blocks.place(x * side, y, bridgeZ + z, w, h, d, .82 + .36 * random(), roll * side, yaw)
    }
    for (const x of [14, 34]) {
      for (let i = -3; i < 9; i++) {
        const flare = i < 1 ? .6 : i === 8 ? .35 : 0
        block(x, .58 * i + .29, 0, 4.1 + flare, .57, 4.5 + flare, 0, random() * .02)
      }
      for (const dz of [-1.6, 0, 1.6]) {
        solids.push({ x: gorgeX + side * x, z: gorgeZ + bridgeZ + dz, r: 2.16, top: deck })
      }
    }
    for (let i = 0; i < 27; i++) {
      const a = (i + .5) * PI / 27
      block(24 + 8.42 * cos(a), 5 + 8.42 * sin(a), 0, 1.03, .99, 4.67, a - PI / 2)
    }
    for (let row = 0; row < 16; row++) {
      const y = 5.24 + row * .56
      const span = sqrt(Math.max(0, 8.75 ** 2 - (y - 5) ** 2))
      const broken = 11.8 - row * (side === 1 ? .15 : .24) + random() * 1.15
      for (const [start, end] of [[broken, 24 - span], [24 + span, 42]]) {
        const count = Math.ceil((end - start) / (1.18 + .29 * random()))
        const width = (end - start) / count
        for (let j = 0; j < count; j++) {
          block(start + (j + .5) * width, y, 0, width, .56, 4.25 + random() * .09)
        }
      }
    }
    for (let i = 0; i < 23; i++) {
      const x = 9.74 + 1.48 * i
      if (i < 2) {
        for (let j = -2; j <= 2; j++) {
          const shift = i === 0 ? random() * .85 : 0
          block(x + shift * .5, deck - .47, j * .9, 1.49 - shift, .94, .9, shift * .42)
        }
      } else block(x, deck - .47, 0, 1.49, .94, 4.5)
      for (const edge of [-1, 1]) {
        if (i < 2 || random() < .28 || i > 20) continue
        block(x, deck + .28, edge * 2.04, 1.46, .56, .47, random() * .04)
        for (const offset of [-.45, 0, .45]) {
          solids.push({ x: gorgeX + x * side + offset, z: gorgeZ + bridgeZ + edge * 2.04, r: .26, top: deck + .56 })
        }
        if (random() < .8) block(x, deck + .67, edge * 2.04, 1.47, .23, .57)
      }
    }
    for (let i = 0; i < 30; i++) {
      const x = 5 + random() * 9, z = (random() - .5) * 10
      const y = ground(x * side, bridgeZ + z)
      const r = .3 + random() * .8
      block(x, y + .13, z, r * 1.42, r * .67, r, random() * 1.3, random() * 3)
    }
  }
  blocks.finish()
}

export function makeGorge(solids, cull) {
  const group = new T.Group()
  group.position.set(gorgeX, 0, gorgeZ)
  const random = mulberry32(213)
  cavern(group, random)
  const stones = crags(group, random, solids)
  brokenBridge(group, random, solids)
  waterfall(group, random, stones)
  scene.add(group)
  for (const mesh of group.children) if (mesh.isInstancedMesh) cull?.(mesh, { rocks: true })
}
