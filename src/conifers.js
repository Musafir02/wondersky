import { treeRange } from '../game/quality.js'
import * as T from 'three'
import { camera, scene, shader, uniforms } from './world.js'
import { mulberry32 } from './core.js'
import { brushShader } from './brush.js'

function needles() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  const rand = mulberry32(4919)
  function twig(x, y, angle, length, order, bare) {
    const dx = Math.sin(angle) * length, dy = -Math.cos(angle) * length
    const steps = [9, 6, 11, 18][order]
    ctx.lineWidth = [1.5, 2, 3.3, 6][order]
    ctx.strokeStyle = order > 1 ? '#58452e' : '#485029'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + dx, y + dy)
    ctx.stroke()
    for (let i = 0; i < steps; i++) {
      const t = (i + rand()) / steps
      const a = x + t * dx, b = y + t * dy
      const side = i % 2 ? 1 : -1
      const dir = angle + side * (.46 + rand() * .69)
      const scale = (.54 + rand() * .52) * (1 - t ** 2 * .76)
      if (order) {
        if (order === 1 && bare) continue
        twig(a, b, dir, length * scale * .41, order - 1, bare)
      } else {
        const tip = 3 + 9 * scale
        ctx.strokeStyle = 'hsl(' + (76 + rand() * 25) + ',26%,' + (14 + rand() * 22 + t * 13) + '%)'
        ctx.lineWidth = 1.12 + rand() * 1.16
        ctx.beginPath()
        ctx.moveTo(a,b)
        ctx.lineTo(a + Math.sin(dir) * tip,b - Math.cos(dir) * tip)
        ctx.stroke()
      }
    }
  }
  for (const offset of [0, 512]) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(offset + 3, 3, 506, 506)
    ctx.clip()
    twig(offset + 256, 509, 0, offset ? 447 : 477, 3, offset !== 0)
    ctx.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.premultiplyAlpha = true
  map.anisotropy = 4
  return map
}

function spruce(type, simple) {
  const random = mulberry32(773 + type)
  const vertices = [], coords = [], indices = [], tones = [], bends = []
  const base = [.17,.24,.37][type]
  const tiers = [22,19,17][type]
  for (let row = -3; row < tiers; row++) {
    const t = Math.max(0,row / tiers)
    const dead = row < 0
    const level = dead ? base * (1 + row * .21) : base + (.99 - base) * t
    const radius = [.16,.20,.164][type] * Math.pow(1 - t, .72) * (.79 + random() * .32)
    const count = dead ? 4 : 6 + Math.floor(random() * 4)
    for (let k = 0; k < count; k++) {
      const angle = (k + random() * .58) * 2 * Math.PI / count + row * 2.4
      const x = Math.cos(angle), z = Math.sin(angle)
      const length = radius * (.53 + random() * .70) * (dead ? .73 : 1)
      const rise = -.42 + .58 * random() + .68 * t ** 3
      const tilt = random() * 1.2 - .6
      const start = vertices.length / 3
      const y = level + random() * .034
      const shade = .63 + random() * .56
      for (let j = 0; j <= 2; j += simple ? 2 : 1) {
        const u = j / 2
        const h = y + length * rise * u
        for (let i = -1; i <= 1; i++) {
          const across = i * length * (.41 + .05 * t)
          const drop = Math.abs(across) * (.31 + .22 * (1 - t))
          vertices.push(x * length * u - z * across, h - drop + tilt * across, z * length * u + x * across)
          coords.push((dead ? .75 : .25) + .246 * i, u)
          tones.push(shade)
          bends.push(j === 1 ? length * .095 : 0)
        }
      }
      for (const corner of simple ? [0,1] : [0,1,3,4]) {
        const a = start + corner
        indices.push(a,a+1,a+3,a+3,a+1,a+4)
      }
    }
  }
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(coords,2))
  geometry.setAttribute('tone', new T.Float32BufferAttribute(tones,1))
  geometry.setAttribute('bend', new T.Float32BufferAttribute(bends,1))
  geometry.setIndex(indices)
  geometry.instanceCount = 0
  return geometry
}

const branch = `
${brushShader}
attribute vec4 root;
attribute float tone,bend;
varying vec2 st;
varying vec3 p;
varying vec3 tint,haze;
varying float cutoff;
void main(){
  float seed=fract(root.w);
  float angle=seed*83.;
  mat2 rot=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vec2 radial=rot*position.xz;
  float h=root.z;
  vec3 base=vec3(root.x,floor(root.w)/64.,root.y);
  float phase=dot(root.xy,vec2(.46,.23))-clockTime*1.65;
  float wind=(.005*sin(phase)+.002*sin(phase*2.31+position.y*14.))*position.y*uv.y;
  radial*=.84+.37*fract(seed*43.);
  radial+=vec2(1.,.38)*wind;
  radial+=rot*vec2(.024*position.y*position.y,0.);
  float d=distance(cameraPosition.xz,root.xy)/TREE_RANGE;
  float y=position.y-bend*(1.-smoothstep(12.,21.+seed*9.,d));
  if(h<5.) y=pow(max(y,0.),1.38);
  p=base+h*vec3(radial.x,y,radial.y);
  #if defined(GAME) || defined(CAST)
    if(uv.y>0. && abs(p.y-brushCenter.y)<4.){
      vec3 contact=contactAt(p);
      float flex=uv.y*(.30+.09*sin(clockTime*12.+seed*57.));
      p.xz+=contact.xy*flex;
      p.y-=contact.z*flex*.47;
    }
  #endif
  st=uv;
  #ifdef CAST
    cutoff=.23;
  #else
    float farFade=smoothstep(39.+seed*6.,58.+seed*5.,d);
    cutoff=.20+farFade*.83+.84*(1.-smoothstep(.72,2.1,distance(cameraPosition,p)));
    vec3 facing=normalize(vec3(radial.x,.043+.09*uv.y,radial.y));
    float direct=land(p.xz).r;
    #ifdef GAME
      direct*=stoneSun(p)*(.27+.73*canopyLight(p));
    #endif
    vec4 atmosphere=atmosphereAt(p);
    float rim=max(dot(normalize(p-cameraPosition),sun),0.);
    vec3 light=daylight(facing,direct);
    light+=vec3(.145,.153,.16)*(1.-direct)*skyState.x;
    light+=vec3(.56,.42,.156)*rim*rim*direct*skyState.x*(1.-skyState.z)*uv.y;
    tint=mix(vec3(.74,.90,1.06),vec3(1.16,1.06,.78),fract(seed*197.));
    tint*=tone*(.76+.41*uv.y)*(.82+.33*position.y)*light*lightTint*atmosphere.w;
    haze=atmosphere.rgb;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`

const foliage = `
uniform sampler2D needleMap;
#ifndef FAST_SHADOWS
uniform vec3 hikerFocus;
#endif
varying vec2 st;
varying vec3 tint,haze,p;
varying float cutoff;
void main(){
  vec4 needles=texture2D(needleMap,st,-.62);
  if(needles.a<cutoff) discard;
  #ifdef CAST
    gl_FragColor=vec4(1.);
  #else
    float coverage=smoothstep(cutoff,cutoff+.32,needles.a);
    #ifdef GAME
      vec3 ray=hikerFocus-cameraPosition;
      vec3 relative=p-cameraPosition;
      float t=clamp(dot(relative,ray)/max(.01,dot(ray,ray)),0.,1.);
      vec3 offset=relative-ray*t;
      offset.y*=.56;
      coverage*=smoothstep(.44,.91,length(offset));
      if(coverage<.06) discard;
    #endif
    float value=needles.g/needles.a;
    vec3 pigment=mix(vec3(.09,.34,.36),vec3(.42,.72,.36),smoothstep(.15,.56,value));
    gl_FragColor=vec4(pigment*tint+haze,plantCoverage(coverage));
  #endif
}`

export function conifers(game, capacity, cull) {
  uniforms.needleMap = { value: needles() }
  const range = treeRange()
  const material = shader(branch, foliage, {
    defines: game ? { GAME: 1 } : {}, side: T.DoubleSide, alphaToCoverage: true,
  })
  const cast = shader(branch, foliage, { defines: { CAST: 1 }, side: T.DoubleSide, colorWrite: false })
  function batch(type, simple, shadow) {
    const geometry = spruce(type, simple)
    const roots = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
    roots.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('root', roots)
    const mesh = new T.Mesh(geometry, shadow ? cast : material)
    mesh.frustumCulled = false
    if (game) mesh.layers.set(shadow ? 4 : 1)
    scene.add(mesh)
    return { geometry, roots, capture: shadow && cull?.(mesh, { branches: true }) }
  }
  const visible = Array.from({ length: 6 }, (_, i) => batch(i % 3, i >= 3, false))
  const casters = game ? [0, 1, 2].map(type => batch(type, true, true)) : []
  const bounds = new T.Sphere()
  const nearby = new Float32Array(capacity * 4)
  let count = 0
  function upload(batches) {
    for (const { geometry, roots } of batches) {
      roots.clearUpdateRanges()
      if (!geometry.instanceCount) continue
      roots.addUpdateRange(0, geometry.instanceCount * 4)
      roots.needsUpdate = true
    }
  }
  function reset() {
    count = 0
    for (const { geometry } of casters) geometry.instanceCount = 0
  }
  function add(x, z, h, packed) {
    nearby[count++] = x
    nearby[count++] = z
    nearby[count++] = h
    nearby[count++] = packed
    if (game) {
      const { geometry, roots } = casters[Math.floor((packed - Math.floor(packed)) * 3)]
      roots.setXYZW(geometry.instanceCount++, x, z, h, packed)
    }
  }
  function update(changed, view) {
    if (changed) {
      if (cull) for (const caster of casters) caster.capture()
      else upload(casters)
    }
    for (const { geometry } of visible) geometry.instanceCount = 0
    for (let i = 0; i < count; i += 4) {
      const x = nearby[i], z = nearby[i + 1], h = nearby[i + 2], packed = nearby[i + 3]
      const seed = packed - Math.floor(packed)
      const d2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2
      if (d2 > ((58 + seed * 5) * range) ** 2) continue
      bounds.center.set(x, Math.floor(packed) / 64 + h * .5, z)
      bounds.radius = h * .61
      if (!view.intersectsSphere(bounds)) continue
      const lod = d2 < ((21 + seed * 9) * range) ** 2 ? 0 : 3
      const { geometry, roots } = visible[lod + Math.floor(seed * 3)]
      roots.setXYZW(geometry.instanceCount++, x, z, h, packed)
    }
    upload(visible)
  }
  return { reset, add, update }
}
