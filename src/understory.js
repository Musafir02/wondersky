import { cellBounds, plantCell } from './visibility.js'
import { corollas } from './corollas.js'
import * as T from 'three'
import { camera, height, scene, shader, uniforms } from './world.js'
import { hash32, mulberry32 } from './core.js'
import { fieldAt, structure } from './grass.js'
import { pathAt, clearRegion } from '../game/regions.js'
import { clearGorge } from '../game/gorge-terrain.js'
import { surfaceLevel } from '../game/terrain.js'
import { inMeadow } from '../game/alpine.js'
import { brushShader } from './brush.js'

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
  const colors = ['#fff6dc', '#ffa91e', '#8364f7', '#ff5176']
  const spire = kind === 2
  const count = [10, 9, 6, 7][kind]
  for (let i = 0; i < count; i++) {
    const x = 15 + random() * 226
    const y = 14 + random() * 102
    const lean = (random() - .5) * 64
    const base = x - lean
    stem(ctx, base, 256, x, y, 2.2, '#637942')
    for (let leaf = 0; leaf < 7; leaf++) {
      const t = .15 + random() * .48
      const side = leaf % 2 ? 1 : -1
      const joint = base + lean * (.66 * t + .34 * t * t)
      const level = 256 + (y - 256) * t
      const len = 7 + random() * 11
      oval(ctx, joint + side * len * .63, level - len * .62, spire ? 5 : 3, len,
        side * (.55 + random() * .56), leaf % 2 ? '#637d3d' : '#435d32')
    }
    if (spire) {
      for (let n = 0; n < 23; n++) {
        const side = n % 2 ? 1 : -1
        const width = 2.8 + Math.sqrt(n) * 1.58
        const a = x + side * width - lean * n * .018
        oval(ctx, a, y + n * 2.7, width, 4.3, side * .9,
          n < 4 ? '#ddd3ff' : n % 3 ? colors[kind] : '#5143a4')
        oval(ctx, a, y + n * 2.7 - 2, width * .61, 1.65, side * .6, '#bbb4fa')
      }
    } else {
      const radius = 9 + random() * 7.5
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, .48 + random() * .55)
      const petals = kind === 0 ? 7 : 5
      ctx.rotate(lean * .4)
      for (let n = 0; n < petals; n++) {
        ctx.rotate(2 * Math.PI / petals)
        oval(ctx, 0, radius * .65, radius * (kind === 0 ? .32 : .53), radius * .58, 0, colors[kind])
      }
      oval(ctx, 0, 0, radius * .4, radius * .4, 0, kind === 3 ? '#7a304a' : '#dd8b19')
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

const flowersPerCell = 40 * 12
const plantCapacity = (17 ** 2 + 2 * 7 ** 2) * 7 + 7 ** 2 * flowersPerCell

function plantLayer(game) {
  const plane = new T.PlaneGeometry(1, 1, 2, 2)
  const geometry = new T.InstancedBufferGeometry().copy(plane)
  const roots = new T.InstancedBufferAttribute(new Float32Array(plantCapacity * 4), 4)
  roots.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('root', roots)
  const material = shader(
    `
    attribute vec4 root;
    ${brushShader}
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
      float fade=flower?1.-smoothstep(22.+seed*8.,40.+seed*7.,dist):1.-smoothstep(91.,119.,dist);
      fade*=smoothstep(.65,1.76,dist);
      if(fade<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float h=flower?.52+seed*.49+(kind==2.?.14:0.):tree?2.15+2.12*seed:.62+.78*seed;
      float w=h*(tree?.74:flower?.57+.27*fract(seed*13.):1.32+.4*fract(seed*19.));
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
      float wind=(.32+wave*.43+.19*sin(clockTime*2.46+seed*25.))*h*t*t*(flower?.21:.027);
      vec2 offset=side*position.x*w+vec2(wind,wind*.38);
      if(layer>0.) offset+=vec2(-side.y,side.x)*w*t*(.16-1.32*position.x*position.x);
      vec3 p=base+vec3(offset.x,h*t*fade,offset.y);
      #ifdef GAME
        if(dist<16. && t>0.){
          vec3 probe=flower?base:mix(base,p,.65);
          vec3 bend=contactAt(probe);
          if(flower){
            p.xz+=bend.xy*h*t*(.52+.31*t);
            p.y-=h*t*.79*bend.z*bend.z;
          }else{
            float flex=tree?.22*abs(position.x):.39*t;
            p.xz+=flex*bend.xy;
            p.y-=flex*bend.z*.57;
          }
        }
      #endif
      vec3 mask=land(base.xz);
      float direct=mask.r;
      #ifdef GAME
        direct*=sunshine(p);
      #endif
      vec3 normal=normalize(vec3(offset.x,.25+.48*t,offset.y));
      vec4 atmosphere=atmosphereAt(p);
      light=daylight(normal,direct)*lightTint*atmosphere.w*(1.-.44*mask.g);
      light*=mix(vec3(.54,.62,.54),vec3(1.08,1.10,1.01),t);
      if(flower) light*=vec3(1.13,1.1,1.17);
      light*=cloudLight(base.xz);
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
      gl_FragColor=vec4(light*tex.rgb/tex.a*vec3(1.,1.05,1.16)+haze,plantCoverage(alpha));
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
  const x = i * 16, z = j * 16
  const elk = x > -208 && x < -48 && z > -32 && z < 112
  const basin = x > 720 && x < 836 && z > -726 && z < -610
  const village = x >= -80 && x <= 64 && z >= 0 && z <= 112
  const groups = elk || basin ? 40 : village ? 30 : 17
  for (let group = 0; group < groups; group++) {
    const cx = x + random() * 16, cz = z + random() * 16
    const forest = canopyAt(cx, cz) > .16 || (cx > 100 && cx < 440 && cz > 10 && cz < 201)
    const bend = fieldAt(cx * .06, cz * .06) - .5
    const valley = Math.hypot((cx + 122) / 61, (cz - 46 + (cx + 122) * .53 + bend * 24) / 31)
    const verge = village ? .48 : .19
    const bloom = forest ? 0 : basin && inMeadow(cx, cz) ? .72 : Math.max(verge, 1 - T.MathUtils.smoothstep(valley, .42, 1.1))
    const drift = fieldAt(cx * .091 + 19, cz * .12)
    const mix = fieldAt(cx * .062, cz * .09 + 8) + (random() - .5) * .28
    const kind = mix < .315 ? 1 : mix < .49 ? 0 : mix < .74 ? 2 : 3
    if (forest && kind !== 0) continue
    if (group >= 14 && random() > bloom * (.32 + 1.55 * drift)) continue
    const count = Math.min(12, Math.ceil(3 + random() * 4 + bloom * drift * 14))
    for (let n = 0; n < count; n++) {
      const span = (random() - .5) * (3 + 5 * bloom)
      const a = cx + span, b = cz + random() * 2.8 - 1.4 - span * .46
      const y = height(a, b)
      if (y < surfaceLevel(a, b) + .73 || (y > 69 && !inMeadow(a, b)) ||
          pathAt(a, b) > .05 || canopyAt(a, b) > .28 || clearGorge(a, b) || structure(a, b)) continue
      if (Math.abs(height(a + .7, b) - y) + Math.abs(height(a, b + .7) - y) > .31) continue
      const species = random() < .15 + .15 * bloom ? (kind === 2 ? 0 : 2) : kind
      flowers.push(a, y - .046, b, species + random() * .999)
    }
  }
  return flowers
}

export function understory(game, canopyAt, stamp, solids) {
  uniforms.plantMap = { value: atlas() }
  const { geometry, roots } = plantLayer(game)
  const close = corollas(9 * flowersPerCell, game)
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
      if (tree && solids) {
        const h = 2.15 + 2.12 * (group[i + 3] % 1)
        const bottom = group[i + 1]
        solids.push({ x: group[i], z: group[i + 2], r: h * .014, bottom, top: bottom + h * .75 })
      }
      stamp(group[i], group[i + 2], tree ? 2.25 : 1.42, tree ? .84 : .62)
    }
  }
  const cache = new Map()
  const cells = []
  const bounds = new T.Sphere()
  const boundsFor = cellBounds(height, 16, 2.6, 4)
  function stream(x, z, view, hidden) {
    cells.length = 0
    for (let i = x - 8; i <= x + 8; i++) {
      for (let j = z - 8; j <= z + 8; j++) {
        const key = i * 256 + j
        const group = groves.get(key)
        const ring = Math.max(Math.abs(i - x), Math.abs(j - z))
        if (group) {
          group.cell ??= plantCell(group, 4, 5.5)
          cells.push({ ...group.cell, layers: ring <= 3 ? 3 : 1 })
        }
        if (ring > 3) continue
        const box = boundsFor(i * 16, j * 16)
        if (!view.intersectsBox(box) || hidden?.(box)) continue
        const flowers = cache.get(key) ?? plantCell(blooms(i, j, canopyAt), 4, 2.5)
        cache.delete(key)
        cache.set(key, flowers)
        if (flowers.data.length) cells.push({ ...flowers, layers: 1, near: ring <= 1 })
      }
    }
    while (cache.size > 81) cache.delete(cache.keys().next().value)
  }
  return function update(u, v, view, hidden) {
    const x = Math.floor(u / 2), z = Math.floor(v / 2)
    stream(x, z, view, hidden)
    close.reset()
    let count = 0
    for (const { data, box, layers, near } of cells) {
      if (!view.intersectsBox(box) || hidden?.(box)) continue
      // Preserve original draw order for overlapping alpha-to-coverage cards.
      for (let layer = 0; layer < layers; layer++) {
        for (let i = 0; i < data.length; i += 4) {
          const kind = data[i + 3]
          const flower = kind < 4
          bounds.center.fromArray(data, i)
          const d2 = bounds.center.distanceToSquared(camera.position)
          const far = flower ? 40 + 7 * (kind % 1) : layer ? 41 : 119
          if (d2 > (far + .01) ** 2 || d2 < .649 ** 2) continue
          bounds.radius = flower ? 2.5 : kind >= 6 ? 5.5 : 2.8
          if (!view.intersectsSphere(bounds)) continue
          roots.setXYZW(count++, data[i], data[i+1], data[i+2], kind + layer * 8)
          if (near && d2 < 16.01 ** 2) close.append(data, i)
        }
      }
    }
    close.upload()
    geometry.instanceCount = count
    roots.clearUpdateRanges()
    if (!count) return
    roots.addUpdateRange(0, count * 4)
    roots.needsUpdate = true
  }
}
