import { deferMesh } from '../src/visibility.js'
import * as T from 'three'
import { scene, shader } from '../src/world.js'
import { mulberry32 } from '../src/core.js'

export const stone = 0, wood = 1, slate = 2, glass = 3, trim = 4, lime = 5, moss = 6, gold = 7, coral = 8, enamel = 9, lantern = 10
const { sin, cos, PI } = Math

function surfaces() {
  return shader(`
  attribute vec2 finish;
  varying vec3 p,n;
  varying vec2 st,mat;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    n=mat3(modelMatrix)*normal;
    mat=finish;
    st=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`, `
  varying vec3 p,n;
  varying vec2 st,mat;
  float hash(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711056,.00583715))));}
  float joint(vec2 uv,float w){
    vec2 d=abs(fract(uv)-.5);
    vec2 aa=max(fwidth(uv),vec2(.006));
    vec2 inside=1.-smoothstep(vec2(.5-w)-aa,vec2(.5)+aa,d);
    return mix(inside.x*inside.y,1.,smoothstep(.25,1.,max(aa.x,aa.y)));
  }
  void main(){
    if(mirrorPass>.5 && p.y<0.)discard;
    vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
    vec2 world=vec2(p.x+.61*p.z,p.y-.45*p.z);
    float detail=1.-smoothstep(45.,175.,distance(cameraPosition,p));
    float grain=mix(.5,texture2D(cragMap,world*.33).r,detail);
    float stain=texture2D(rockMap,world*vec2(.16,.074)).g;
    vec3 color;
    if(mat.x<.5){
      vec2 block=st*vec2(.94,1.94)+vec2(.014*grain,.016*stain);
      block.x+=.5*mod(floor(block.y),2.);
      color=mix(vec3(.61,.62,.65),vec3(.87,.79,.66),.21+.52*hash(floor(block)));
      color*=mix(.98,.82+.18*joint(block,.033),detail);
      color*=.92+.12*stain+.09*grain;
      color=mix(color*vec3(.54,.75,.73),color,smoothstep(.1,1.45,p.y));
    }else if(mat.x<1.5){
      vec2 plank=st*vec2(.22,3.4);
      float grainLine=texture2D(barkMap,plank.yx*vec2(.13,.41)).r;
      color=vec3(.415,.215,.166)*(.79+.16*hash(floor(plank))+.45*grainLine);
      color*=mix(.98,.82+.18*joint(plank,.043),detail);
    }else if(mat.x<2.5 || (mat.x>8.5 && mat.x<9.5)){
      // Rows cross the slope of each pitched roof.
      vec2 tile=st.yx*vec2(2.62,3.);
      tile.y+=.12*cos(6.283*tile.x);
      tile.x+=.5*mod(floor(tile.y),2.);
      float edge=joint(tile,.055);
      color=mat.x<2.5?vec3(.71,.249,.157):vec3(.115,.51,.56);
      color*=mix(.98,(.91+.2*hash(floor(tile)))*(.74+.26*edge),detail);
      color*=mix(.84+.26*fract(tile.y),1.,smoothstep(.2,.95,fwidth(tile.y)));
    }else if(mat.x<3.5){
      vec3 sky=reflect(normalize(p-cameraPosition),N);
      color=mix(vec3(.07,.19,.3),vec3(.45,.84,.94),smoothstep(-.1,.53,sky.y+.15*grain));
    }else if(mat.x<4.5)color=vec3(.96,.867,.69)*(.93+.11*stain);
    else if(mat.x<5.5)color=vec3(1.,.885,.673)*(.96+.09*stain);
    else if(mat.x<6.5)color=vec3(.38,.6,.195)*(.71+.46*grain);
    else if(mat.x<7.5)color=vec3(1.,.612,.156);
    else if(mat.x<8.5)color=vec3(.91,.148,.103);
    else color=vec3(1.09,.69,.325);
    float sunlit=sunshine(p+.08*N)*(1.-shade(p));
    vec3 bounce=vec3(.21,.16,.105)*(1.-abs(N.y))*(1.-.56*skyState.z);
    vec3 lit=color*mat.y*(daylight(N,sunlit)+bounce)*(.9+.1*N.y);
    if((mat.x>2.5 && mat.x<3.5) || mat.x>9.5)lit+=vec3(3.72,1.65,.32)*(1.-skyState.x);
    gl_FragColor=vec4(air(lit,p),1.);
  }`, { side: T.DoubleSide, defines: { PLAYER: 1 } })
}

// Keep placement and collision independent of the camera. Defer vertex,
// normal and UV construction until a spatial batch enters the main view.
export function builders(solids, seed, structural = false) {
  const random = mulberry32(seed)
  const faces = []
  function face(corners, kind, value) {
    faces.push({ corners, kind, value })
  }
  function buffers() {
    return { positions: [], normals: [], uv: [], finishes: [], indices: [] }
  }
  const a = new T.Vector3(), b = new T.Vector3()
  function emit({ positions, normals, uv, finishes, indices }, { corners, kind, value }) {
    const start = positions.length / 3
    a.fromArray(corners[1]).sub(b.fromArray(corners[0]))
    const length = a.length()
    a.normalize()
    const normal = b.fromArray(corners.at(-1)).sub(new T.Vector3(...corners[0])).cross(a).negate().normalize()
    const up = new T.Vector3().crossVectors(normal, a)
    const origin = new T.Vector3(...corners[0])
    for (const point of corners) {
      positions.push(...point)
      normals.push(normal.x, normal.y, normal.z)
      const delta = new T.Vector3(...point).sub(origin)
      uv.push(delta.dot(a), delta.dot(up))
      finishes.push(kind, value)
    }
    if (length > 0) for (let i = 2; i < corners.length; i++) indices.push(start, start + i - 1, start + i)
  }
  function site(x, y, z, angle = 0) {
    const c = cos(angle), s = sin(angle)
    const world = (u, v, w) => [x + c * u + s * w, y + v, z + c * w - s * u]
    function prism(points, w, depth, kind, value = 1) {
      const front = points.map(([u, v]) => world(u, v, w + depth / 2))
      const back = points.map(([u, v]) => world(u, v, w - depth / 2))
      face(front, kind, value)
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length
        face([back[j], front[j], front[i], back[i]], kind, value)
      }
      face(back.reverse(), kind, value)
    }
    function solid(u, v, w, width, h, depth) {
      const [px, py, pz] = world(u, v, w)
      solids.push({ x: px, z: pz, bottom: py, top: py + h, c, s, halfX: width / 2, halfZ: depth / 2 })
    }
    function box(u, v, w, width, h, depth, kind = stone, value = 1, hard = structural, tilt = 0) {
      const l = width / 2, r = h / 2
      const points = [[-l, -r], [l, -r], [l, r], [-l, r]].map(([i, j]) =>
        [u + i * cos(tilt) - j * sin(tilt), v + r + j * cos(tilt) + i * sin(tilt)])
      prism(points, w, depth, kind, value)
      if (hard) solid(u, v, w, width, h, depth)
    }
    function arch(u, v, w, radius, rise, depth, rim, crown, count = 17) {
      for (let i = 0; i < count; i++) {
        const point = (k, border) => [
          u + (radius + border) * cos(k * PI / count),
          v + (rise + border) * sin(k * PI / count),
        ]
        const a = point(i, rim), b = point(i + 1, rim)
        if (structural) {
          const [left, low] = point(i + 1, 0), [right, high] = point(i, 0)
          const bottom = Math.min(low, high)
          solid((left + right) / 2, bottom, w, right - left, (crown || Math.max(a[1], b[1])) - bottom, depth)
        }
        const key = i === (count - 1) / 2
        if (crown) prism([a, [a[0], crown], [b[0], crown], b], w, depth, stone, .94)
        prism([point(i, 0), a, b, point(i + 1, 0)],
          w, depth + (key ? .42 : .19), trim, key ? 1.32 : .9 + .27 * random())
      }
    }
    function spire(bottom, radius, rise) {
      const tip = world(0, bottom + rise, 0)
      const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
      const ring = (k, scale, lift) => {
        const [i, j] = corners[k % 4]
        return world(i * radius * scale, bottom + rise * lift, j * radius * scale)
      }
      for (let i = 0; i < 4; i++) {
        face([ring(i, 1, 0), ring(i+1, 1, 0), ring(i+1, .68, .18), ring(i, .68, .18)], enamel, 1)
        face([ring(i, .68, .18), ring(i+1, .68, .18), tip], enamel, .82)
      }
      box(0, bottom - .17, 0, radius * 2, .19, radius * 2, gold, 1, false)
      box(0, bottom + rise - .4, 0, .24, 1.98, .24, gold, 1, false)
      box(0, bottom + rise + .79, 0, .74, .74, .74, lantern, 1, false, PI/4)
    }
    function drum(bottom, tall, lower, upper, kind, count = 16) {
      const ring = (r, v) => Array.from({ length: count }, (_, k) => {
        const angle = (k - .5) * 2 * PI / count
        return world(r * sin(angle), v, r * cos(angle))
      })
      const base = ring(lower, bottom), cap = ring(upper, bottom + tall)
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count
        face([base[i], base[j], cap[j], cap[i]], kind, 1)
      }
      face(cap, kind, 1)
      face(base.reverse(), kind, .78)
    }
    return { box, prism, arch, world, solid, spire, drum }
  }
  function finish(moving = false) {
    const material = surfaces()
    if (moving) return meshFor(faces, material, true)
    const groups = new Map()
    const point = new T.Vector3()
    for (const face of faces) {
      const [x, , z] = face.corners[0]
      const key = Math.floor(x / 64) * 256 + Math.floor(z / 64)
      if (!groups.has(key)) groups.set(key, { box: new T.Box3(), faces: [] })
      const group = groups.get(key)
      group.faces.push(face)
      for (const corner of face.corners) group.box.expandByPoint(point.fromArray(corner))
    }
    for (const { box, faces } of groups.values()) {
      deferMesh(scene, box, () => meshFor(faces, material, false))
    }
    faces.length = 0
  }
  function meshFor(batch, material, moving) {
    const data = buffers()
    for (const face of batch) emit(data, face)
    const { positions, normals, uv, finishes, indices } = data
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setAttribute('finish', new T.Float32BufferAttribute(finishes, 2))
    geo.setIndex(indices)
    const mesh = new T.Mesh(geo, material)
    mesh.userData.staticBuilding = !moving
    mesh.layers.enable(3)
    scene.add(mesh)
    return mesh
  }
  return { random, site, finish }
}
