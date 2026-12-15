import * as T from 'three'
import { height, scene, shader, uniforms } from './world.js'
import { hash32, mulberry32 } from './core.js'
import { structure } from './grass.js'
import { pathAt, clearRegion } from '../game/regions.js'
import { clearGorge } from '../game/gorge-terrain.js'
import { surfaceLevel } from '../game/terrain.js'
import { inMeadow } from '../game/alpine.js'

function oval(ctx, x, y, rx, ry, angle, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  ctx.fill()
}

function stem(ctx, x, y, a, b, width, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(x + (a - x) * .33, (b + y) * .5, a, b)
  ctx.stroke()
}

function wildflowers(ctx, random, kind) {
  const colors = ['#fffce4', '#ffd54e', '#9e8bfd', '#ec839b']
  const spire = kind === 2
  const count = spire ? 6 : 11
  for (let i = 0; i < count; i++) {
    const x = 15 + random() * 226
    const y = 14 + random() * 102
    const lean = (random() - .5) * 40
    const base = x - lean
    stem(ctx, base, 256, x, y, 1.6, '#699139')
    for (let leaf = 0; leaf < 5; leaf++) {
      const t = .15 + random() * .48
      const side = leaf % 2 ? 1 : -1
      oval(ctx, base + lean * t + side * 6, 256 + (y - 256) * t, 3, 11, side * .76, '#81a339')
    }
    if (spire) {
      for (let n = 0; n < 18; n++) {
        const side = n % 2 ? 1 : -1
        const width = 1.6 + n * .17
        oval(ctx, x + side * width - lean * n * .018, y + n * 2.9, width, 4, side * .9,
          n < 4 ? '#ece1ff' : n % 3 ? colors[kind] : '#7154bf')
      }
    } else {
      const radius = 3.8 + random() * 4.6
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, .48 + random() * .55)
      for (let n = 0; n < 8; n++) {
        ctx.rotate(Math.PI / 4)
        oval(ctx, 0, radius * .64, radius * .29, radius * .56, 0, colors[kind])
      }
      oval(ctx, 0, 0, radius * .44, radius * .44, 0, kind === 0 ? '#ffa51f' : '#a05221')
      ctx.restore()
    }
  }
}

function shrub(ctx, random, kind) {
  const tree = kind >= 6
  const hue = [92, 72, 82, 101][kind - 4]
  const clusters = []
  const base = tree ? 173 : 248
  if (tree) stem(ctx, 128, 256, 128, 64, 8, '#695139')
  const limbs = tree ? 16 : 23
  for (let i = 0; i < limbs; i++) {
    const side = random() * 2 - 1
    const x = 128 + side * (tree ? 78 : 82)
    const y = 43 + random() * (tree ? 85 : 130) + side * side * (tree ? 36 : 59)
    const joint = tree ? Math.max(y + 22, base - random() * 95) : 254
    stem(ctx, 128, joint, x, y, tree ? 2 : 2.6, '#59452a')
    for (let j = 0; j < 5; j++) {
      const a = x + random() * 46 - 23, b = y + random() * 48 - 24
      stem(ctx, x, y, a, b, .95, '#5c522f')
      clusters.push([a, b, random()])
    }
  }
  clusters.sort((a, b) => a[2] - b[2])
  for (const [x, y, depth] of clusters) {
    for (let i = 0; i < 36; i++) {
      const angle = random() * Math.PI * 2
      const radius = random() ** .7 * (tree ? 21 : 24)
      const a = x + Math.sin(angle) * radius
      const b = y + Math.cos(angle) * radius
      const sun = (1 - b / 256) * 10 + depth * 12 + (y - b) * .41
      const light = 6 + sun + random() * 21
      const tint = hue - sun * .54 + random() * 16
      const size = (tree ? 1.1 : 1.35) + random() * 1.85
      oval(ctx, a, b, size, size * 1.84, angle, `hsl(${tint},${29 + random() * 23}%,${light}%)`)
    }
  }
}

function atlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  const random = mulberry32(853)
  for (let kind = 0; kind < 8; kind++) {
    ctx.save()
    ctx.translate((kind % 4) * 256, kind < 4 ? 0 : 256)
    ctx.beginPath()
    ctx.rect(3, 3, 250, 253)
    ctx.clip()
    if (kind < 4) wildflowers(ctx, random, kind)
    else shrub(ctx, random, kind)
    ctx.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.premultiplyAlpha = true
  return map
}

function plantLayer(game) {
  const plane = new T.PlaneGeometry(1, 1, 2, 2)
  const geometry = new T.InstancedBufferGeometry().copy(plane)
  const roots = new T.InstancedBufferAttribute(new Float32Array(8192 * 4), 4)
  roots.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('root', roots)
  const material = shader(
    `
    attribute vec4 root;
    varying vec2 st;
    varying vec3 light,haze;
    varying float cutoff;
    void main(){
      vec3 base=root.xyz;
      float layer=floor(root.w*.125);
      float kind=mod(floor(root.w),8.);
      float seed=fract(root.w);
      bool flower=kind<4.;
      bool tree=kind>=6.;
      float dist=distance(base,cameraPosition);
      float fade=flower?1.-smoothstep(18.+seed*8.,32.+seed*6.,dist):1.-smoothstep(91.,119.,dist);
      float h=flower?.48+seed*.31:tree?2.15+2.12*seed:.62+.78*seed;
      float w=h*(tree?.74:flower?.81:1.32+.4*fract(seed*19.));
      float t=uv.y;
      vec2 side=normalize(vec2(cameraPosition.z-base.z,base.x-cameraPosition.x)+.00001);
      float across=seed>.5?uv.x:1.-uv.x;
      if(layer>0.){
        float volume=1.-smoothstep(18.+seed*7.,41.,dist);
        float angle=seed*18.9+layer*1.570796;
        side=vec2(cos(angle),sin(angle));
        w*=volume*(.82+.22*fract(seed*29.+layer*.31));
        h*=.81+.22*fract(seed*17.+layer*.53);
        if(layer==1.) across=1.-across;
      }
      st=vec2((clamp(across,.014,.986)+mod(kind,4.))*.25,(clamp(t,.012,.988)+1.-floor(kind*.25))*.5);
      float wave=sin(dot(base.xz,vec2(.46,.23))-clockTime*1.65);
      float wind=(.41-wave*.43+.19*sin(clockTime*2.46+seed*25.))*h*t*t*(flower?.23:.027);
      vec2 offset=side*position.x*w+vec2(wind,wind*.38);
      if(layer>0.) offset+=vec2(-side.y,side.x)*w*t*(.16-1.32*position.x*position.x);
      vec3 p=base+vec3(offset.x,h*t*fade,offset.y);
      vec3 mask=land(base.xz);
      float direct=mask.r;
      #ifdef GAME
        direct*=sunshine(p);
      #endif
      vec3 normal=normalize(vec3(offset.x,.25+.48*t,offset.y));
      vec4 atmosphere=atmosphereAt(p);
      light=daylight(normal,direct)*lightTint*atmosphere.w*(1.-.44*mask.g);
      light*=mix(vec3(.54,.62,.54),vec3(1.08,1.10,1.01),t);
      if(flower) light*=1.1;
      haze=atmosphere.rgb;
      cutoff=(flower?.18:.41)-.14*smoothstep(6.,55.,dist)+.65*(1.-fade);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    uniform sampler2D plantMap;
    varying vec2 st;
    varying vec3 light,haze;
    varying float cutoff;
    void main(){
      vec4 tex=texture2D(plantMap,st,-.54);
      if(tex.a<cutoff*.55) discard;
      float alpha=smoothstep(cutoff*.55,cutoff+.23,tex.a);
      gl_FragColor=vec4(light*tex.rgb/tex.a+haze,alpha);
    }`,
    { defines: game ? { GAME: 1 } : {}, alphaToCoverage: true, side: T.DoubleSide },
  )
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.layers.set(1)
  mesh.renderOrder = 1
  scene.add(mesh)
  return { geometry, roots }
}

function shrubs(i, j, canopyAt) {
  const random = mulberry32(hash32(i, j, 881))
  const bushes = []
  const x = (i + random()) * 16, z = (j + random()) * 16
  const seed = random()
  const forest = canopyAt(x, z) > .16 || (x > 100 && x < 440 && z > 10 && z < 201)
  const count = forest ? 7 : seed < .52 ? 4 : 0
  for (let n = 0; n < count; n++) {
    const a = x + random() * 8 - 4, b = z + random() * 8 - 4
    const y = height(a, b)
    if (y - surfaceLevel(a, b) < .64 || y > 76 || clearRegion(a, b) || clearGorge(a, b) || structure(a, b)) continue
    if (Math.abs(height(a + 1, b) - y) + Math.abs(height(a, b + 1) - y) > .56) continue
    const tree = n === 0 && seed < .33
    const kind = tree ? (forest ? 7 : 6) : (forest || random() > .56 ? 4 : 5)
    bushes.push(a, y - .115, b, kind + random() * .999)
  }
  return bushes
}

function blooms(i, j, canopyAt) {
  const random = mulberry32(hash32(i, j, 350))
  const flowers = []
  for (let group = 0; group < 8; group++) {
    const cx = (i + random()) * 16, cz = (j + random()) * 16
    const forest = canopyAt(cx, cz) > .16 || (cx > 100 && cx < 440 && cz > 10 && cz < 201)
    const kind = Math.floor(random() * 4)
    if (forest && kind !== 0) continue
    for (let n = 0; n < 7; n++) {
      const a = cx + random() * 4 - 2, b = cz + random() * 3 - 1.5
      const y = height(a, b)
      if (y < surfaceLevel(a, b) + .73 || (y > 69 && !inMeadow(a, b)) ||
          pathAt(a, b) > .05 || canopyAt(a, b) > .28 || clearGorge(a, b) || structure(a, b)) continue
      if (Math.abs(height(a + .7, b) - y) + Math.abs(height(a, b + .7) - y) > .31) continue
      flowers.push(a, y - .046, b, kind + random() * .999)
    }
  }
  return flowers
}

export function understory(game, canopyAt, stamp) {
  uniforms.plantMap = { value: atlas() }
  const { geometry, roots } = plantLayer(game)
  const groves = new Map()
  for (let i = -64; i < 64; i++) {
    for (let j = -64; j < 32; j++) {
      const group = shrubs(i, j, canopyAt)
      if (group.length) groves.set(i * 256 + j, group)
    }
  }
  for (const group of groves.values()) {
    for (let i = 0; i < group.length; i += 4) {
      const tree = group[i + 3] >= 6
      stamp(group[i], group[i + 2], tree ? 2.25 : 1.42, tree ? .84 : .62)
    }
  }
  const cache = new Map()
  let lastX, lastZ
  return function update(u, v) {
    const x = Math.floor(u / 2), z = Math.floor(v / 2)
    if (x === lastX && z === lastZ) return
    lastX = x
    lastZ = z
    let offset = 0
    for (let i = x - 8; i <= x + 8; i++) {
      for (let j = z - 8; j <= z + 8; j++) {
        const key = i * 256 + j
        const group = groves.get(key)
        if (group) {
          roots.array.set(group, offset)
          offset += group.length
        }
        if (Math.abs(i - x) <= 3 && Math.abs(j - z) <= 3) {
          if (group) {
            for (let layer = 1; layer <= 2; layer++) {
              roots.array.set(group, offset)
              for (let n = 3; n < group.length; n += 4) roots.array[offset + n] += layer * 8
              offset += group.length
            }
          }
          const flowers = cache.get(key) ?? blooms(i, j, canopyAt)
          cache.delete(key)
          cache.set(key, flowers)
          roots.array.set(flowers, offset)
          offset += flowers.length
        }
      }
    }
    while (cache.size > 81) cache.delete(cache.keys().next().value)
    geometry.instanceCount = offset / 4
    roots.clearUpdateRanges()
    if (offset) roots.addUpdateRange(0, offset)
    roots.needsUpdate = true
  }
}
