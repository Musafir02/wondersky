import * as T from 'three'
import { scene, shader } from '../src/world.js'
import { mulberry32 } from '../src/core.js'

export const stone = 0, wood = 1, slate = 2, glass = 3, trim = 4, lime = 5, moss = 6, gold = 7, coral = 8
const { sin, cos, PI } = Math

function surfaces() {
  return shader(`
  attribute vec2 finish;
  varying vec3 p,n;
  varying vec2 st,mat;
  void main(){
    p=position;
    n=normal;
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
    float grain=texture2D(cragMap,world*.33).r;
    float stain=texture2D(rockMap,world*vec2(.16,.074)).g;
    vec3 color;
    if(mat.x<.5 || mat.x>3.5){
      vec2 uv=st+vec2(.023*grain,.048*stain);
      vec2 projection=abs(N.y)>.65?p.xz:(abs(N.x)>abs(N.z)?p.zy:p.xy);
      vec3 rock=texture2D(rockMap,projection*.43+grain*.034).rgb;
      color=mix(rock,rock.ggg,.68)*vec3(1.46,1.33,1.17)*(.74+grain*.7);
      if(mat.x<.5){
        vec2 block=uv*vec2(1.34,2.55);
        block.x+=hash(vec2(floor(block.y),.6))*5.;
        float variation=hash(floor(block));
        color*=.79+.31*variation+.09*grain;
        color*=.56+.44*joint(block,.046);
      }else if(mat.x>4.5){
        color=mat.x<5.5?vec3(.85,.78,.63)*(.62+.55*stain+.24*grain):vec3(.31,.37,.13)*(.6+grain);
      }
      float patina=smoothstep(.59,.83,stain+.32*grain+.1*N.y);
      color*=mix(vec3(.87,.84,.8),vec3(1.19,1.14,1.05),stain);
      color=mix(color,color*vec3(.47,.61,.3),patina*.83);
      color*=mix(.59,1.,smoothstep(.1,1.5,p.y));
    }else if(mat.x<1.5){
      vec2 uv=st;
      float row=floor(uv.y*4.7);
      vec3 bark=texture2D(barkMap,uv.yx*vec2(.69,.12)+.13*row).rgb;
      color=vec3(1.04,.63,.34)*(.17+.63*bark.r)*(.8+.32*hash(vec2(19.,row)));
      color*=.57+.43*joint(uv*vec2(.19,4.7)+.13,.055);
    }else if(mat.x<2.5){
      vec2 tile=st*vec2(3.3,3.9);
      tile.x+=.5*mod(floor(tile.y),2.);
      float value=.63+.34*hash(floor(tile))+.21*grain;
      color=vec3(.31,.325,.345)*value*(.6+.4*joint(tile,.08));
      color*=.79+.34*fract(tile.y);
    }else{
      vec3 sky=reflect(normalize(p-cameraPosition),N);
      float horizon=smoothstep(-.07,.28,sky.y+.11*grain);
      color=mix(vec3(.96,.48,.11),mix(vec3(.11,.16,.18),vec3(.46,.55,.63),horizon),skyState.x);
    }
    float sunlit=sunshine(p+.08*N);
    vec3 bounce=vec3(.21,.16,.105)*(1.-abs(N.y))*(1.-.56*skyState.z);
    if(mat.x>6.5) color=(mat.x>7.5 ? vec3(1.15,.14,.064) : vec3(1.25,.81,.22))*(.85+grain*.42);
    vec3 lit=color*mat.y*(daylight(N,sunlit)+bounce)*(.9+.1*N.y);
    lit*=1.-.4*shade(p);
    if(mat.x>2.5 && mat.x<3.5)lit+=vec3(2.6,1.12,.23)*(1.-skyState.x);
    gl_FragColor=vec4(air(lit,p),1.);
  }`, { side: T.DoubleSide, defines: { PLAYER: 1 } })
}

export function builders(solids, seed, structural = false) {
  const random = mulberry32(seed)
  const positions = [], normals = [], uv = [], finishes = [], indices = []
  const a = new T.Vector3(), b = new T.Vector3()
  function face(corners, kind, value) {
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
    return { box, prism, arch, world, solid }
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setAttribute('finish', new T.Float32BufferAttribute(finishes, 2))
    geo.setIndex(indices)
    const mesh = new T.Mesh(geo, surfaces())
    mesh.layers.enable(3)
    scene.add(mesh)
  }
  return { random, site, finish }
}
