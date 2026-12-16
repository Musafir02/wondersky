import * as T from 'three'
import { scene, shader } from './world.js'
import { brushShader } from './brush.js'

// One raised blossom per nearby cluster. The folds and central disk remain visible
// from above while climbing, when the upright flower cards are almost edge on.
export function corollas(capacity, game) {
  const vertices = [], pigment = [], indices = []
  function point(x, y, z, part) {
    vertices.push(x, y, z)
    return pigment.push(part) - 1
  }
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3
    const u = Math.cos(angle), v = Math.sin(angle)
    const petal = (r, w, h, tone) => point(u*r - v*w, 1 + h, v*r + u*w, tone)
    const base = petal(.006, 0, 0, .03)
    const left = petal(.064, -.034, .03, .56)
    const vein = petal(.072, 0, .012, .47)
    const right = petal(.064, .034, .03, .62)
    const tip = petal(.111, 0, .047, 1)
    indices.push(base, left, vein, base, vein, right, left, vein, tip, vein, right, tip)
    const center = point(0, 1.031, 0, 2)
    indices.push(center, petal(.028, -.017, .011, 2), petal(.028, .017, .011, 2))
    if (i % 2) {
      const a = point(0, .17+i*.062, 0, -1)
      const b = point(.098*u-.038*v, .26+i*.062, .098*v+.038*u, -.7)
      const c = point(.098*u+.038*v, .26+i*.062, .098*v-.038*u, -.6)
      const d = point(.2*u, .34+i*.062, .2*v, -.35)
      indices.push(a,b,c, b,c,d)
    }
  }
  for (const [u,v] of [[.007,0],[0,.007]]) {
    const a = point(u, 0, v, -1), b = point(-u, 0, -v, -1)
    const c = point(u, 1, v, -.65), d = point(-u, 1, -v, -.65)
    indices.push(a,b,c,b,c,d)
  }
  const geometry = new T.InstancedBufferGeometry()
  const roots = new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  roots.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('part',new T.Float32BufferAttribute(pigment,1))
  geometry.setAttribute('root',roots)
  geometry.setIndex(indices)
  const material = shader(`
    attribute vec4 root;
    attribute float part;
    varying vec3 color;
    ${brushShader}
    void main(){
      float d=distance(root.xyz,cameraPosition);
      if(d>=16.){gl_Position=vec4(2.);return;}
      float seed=fract(root.w), kind=floor(root.w);
      float spin=seed*65.;
      vec2 dir=vec2(cos(spin),sin(spin));
      float h=(.56+.53*seed)*smoothstep(.65,1.76,d)*(1.-smoothstep(10.,16.,d));
      float t=position.y;
      vec3 q=position;
      if(part>=0.){
        float tilt=.25+.94*fract(seed*17.);
        q.yz=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*vec2(q.y-1.,q.z)+vec2(1.,0.);
      }
      q.xz=mat2(dir.x,dir.y,-dir.y,dir.x)*q.xz;
      float wind=sin(dot(root.xz,vec2(.46,.23))-clockTime*1.65);
      q.xz+=(dir*.145+vec2(.115,.05)*wind)*t*t;
      #ifdef GAME
        vec3 bend=contactAt(root.xyz);
        q.xz+=bend.xy*t*.78;
        q.y*=1.-.82*bend.z*bend.z;
      #endif
      vec3 p=root.xyz+q*h;
      vec3 tint=kind<1.?vec3(.98,.94,.8):kind<2.?vec3(1.,.6,.035):
                kind<3.?vec3(.29,.51,1.):vec3(1.,.22,.36);
      vec3 base=mix(tint*vec3(.62,.42,.8),tint+.16,part);
      if(part<0.)base=mix(vec3(.1,.36,.19),vec3(.48,.72,.24),part+1.);
      if(part>1.)base=vec3(1.16,.58,.04);
      float sunlit=land(root.xz).r;
      #ifdef GAME
        sunlit*=sunshine(p);
      #endif
      color=air(base*daylight(normalize(vec3(dir.x*.36,.91,dir.y*.36)),sunlit)*cloudLight(root.xz),p);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    varying vec3 color;
    void main(){gl_FragColor=vec4(color,1.);}
  `, { side:T.DoubleSide, defines:game ? { GAME:1 } : {} })
  const mesh = new T.Mesh(geometry,material)
  mesh.layers.set(1)
  mesh.frustumCulled = false
  scene.add(mesh)
  return {
    reset() { geometry.instanceCount = 0 },
    append(flowers) {
      roots.array.set(flowers,geometry.instanceCount*4)
      geometry.instanceCount += flowers.length/4
    },
    upload() {
      roots.clearUpdateRanges()
      if (!geometry.instanceCount) return
      roots.addUpdateRange(0,geometry.instanceCount*4)
      roots.needsUpdate = true
    },
  }
}
