import { plantCell } from './visibility.js'
import * as T from 'three'
import { camera, height, meadowColor, scene, shader, uniforms } from './world.js'
import { hash32, lerp, mulberry32 } from './core.js'
import { trestle, causeway } from '../game/blackpine.js'
import { gorgeX, gorgeZ } from '../game/gorge-terrain.js'
import { pathAt } from '../game/regions.js'
import { inMeadow } from '../game/alpine.js'
import { surfaceLevel } from '../game/terrain.js'
import { brushShader } from './brush.js'

const grain = new Uint8Array(256 * 256)

export function fieldAt(x, z) {
  const i = Math.floor(x), j = Math.floor(z)
  const a = i & 255, b = (i + 1) & 255
  const u = (j & 255) * 256, v = ((j + 1) & 255) * 256
  return lerp(lerp(grain[u + a], grain[u + b], x - i),
    lerp(grain[v + a], grain[v + b], x - i), z - j) / 255
}

function fieldGrain() {
  const random = mulberry32(440)
  for (let i = 0; i < grain.length; i++) grain[i] = random() * 256
  const map = new T.DataTexture(grain, 256, 256, T.RedFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function meadowAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const random = mulberry32(142)
  const shades = ['#acc097', '#d0d1a2', '#91ac8c', '#ecedba', '#c1c28c', '#849d81']
  for (let kind = 0; kind < 4; kind++) {
    ctx.save()
    ctx.translate(kind * 256, 0)
    ctx.beginPath()
    ctx.rect(3, 2, 250, 254)
    ctx.clip()
    const reed = kind === 3
    const count = [90, 109, 88, 42][kind]
    const spread = [139, 81, 88, 34][kind]
    for (let i = 0; i < count; i++) {
      const x = 8 + random() * 240
      const bend = (random() - .5) * spread + Math.sin(x * .076 + kind) * 9
      const edge = Math.min(1, x / 45, (256 - x) / 45)
      const length = (90 + random() * 140) * (1 - Math.abs(bend) * .003) * (.44 + .56 * edge)
      const width = [2.05, 1.86, 2.17, 3.1][kind] * (.84 + random() * 1.94)
      ctx.fillStyle = shades[Math.floor(random() * shades.length)]
      ctx.globalAlpha = (.7 + random() * .3) * edge
      const foot = 260 - random() * 16
      ctx.beginPath()
      ctx.moveTo(x - width, foot)
      const arch = (kind === 0 ? 1.09 : .8) + .3 * random()
      ctx.quadraticCurveTo(x - width * .45, 256 - length * arch, x + bend, 256 - length)
      ctx.quadraticCurveTo(x + width * .45, 256 - length * (arch - .064), x + width * .25, foot)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    if (reed) {
      for (let i = 0; i < 4; i++) {
        const x = 62 + random() * 136
        const y = 28 + random() * 48
        ctx.fillStyle = '#ded38e'
        ctx.fillRect(x, y, 2.5, 256 - y)
        ctx.fillStyle = '#b47a3e'
        ctx.fillRect(x - 2, y - 22, 6, 26)
      }
    }
    if (kind === 2) {
      for (let i = 0; i < 10; i++) {
        const x = 25 + random() * 196, y = 8 + random() * 51
        const lean = random() * 50 - 25
        ctx.strokeStyle = '#c2b684'
        ctx.lineWidth = 1.15
        ctx.beginPath()
        ctx.moveTo(x - lean, 254)
        ctx.quadraticCurveTo(x - lean, 92, x, y)
        ctx.stroke()
        ctx.fillStyle = i % 3 ? '#e1ccb0' : '#bf9c99'
        for (let n = 0; n < 11; n++) {
          const side = n % 2 ? 1 : -1
          const dx = side * (.5 + random() * n * .69)
          const joint = x - lean * n * .016
          ctx.beginPath()
          ctx.moveTo(joint, y + n * 3 + 7)
          ctx.lineTo(joint + dx, y + n * 3)
          ctx.stroke()
          ctx.beginPath()
          ctx.ellipse(joint + dx, y + n * 3, 1.15, 3.3, side * .46, 0, 2 * Math.PI)
          ctx.fill()
        }
      }
    }
    ctx.restore()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.premultiplyAlpha = true
  return texture
}

function blades(count) {
  const vertices = [], indices = [], tones = []
  const random = mulberry32(362)
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + random() * .6
    const x = Math.sin(angle), z = Math.cos(angle)
    const h = .68 + .52 * random()
    const root = .08 + .49 * random()
    const lean = .11 + random() * .46
    const thickness = .016 + random() * .018
    const tone = .82 + random() * .37
    const start = vertices.length / 3
    for (const t of [0, .4, .75]) {
      const radius = root + lean * t * t
      const width = thickness * (1 - t * .7)
      const y = h * t
      vertices.push(x * radius - z * width, y, z * radius + x * width)
      vertices.push(x * radius + z * width, y, z * radius - x * width)
      tones.push(tone * .86, tone * 1.08)
    }
    vertices.push(x * (root + lean), h, z * (root + lean))
    tones.push(tone)
    for (const index of [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]) indices.push(start + index)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('tone', new T.Float32BufferAttribute(tones, 1))
  geometry.setIndex(indices)
  return geometry
}

function grassBatch(capacity, layer, game, bladeCount) {
  const close = layer === 'blades'
  const short = layer === 'short'
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8)
  buffer.setUsage(T.DynamicDrawUsage)
  const geometry = new T.InstancedBufferGeometry().copy(close ? blades(bladeCount) : new T.PlaneGeometry(1, 1))
  geometry.setAttribute('root', new T.InterleavedBufferAttribute(buffer, 4, 0))
  geometry.setAttribute('traits', new T.InterleavedBufferAttribute(buffer, 4, 4))
  geometry.instanceCount = 0
  const material = shader(
    `
    attribute vec4 root,traits;
    #ifdef BLADES
      attribute float tone;
    #endif
    ${meadowColor}
    ${brushShader}
    varying vec3 p,light,haze;
    varying vec2 st;
    varying float cutoff;
    void main(){
      vec2 base=root.xz;
      float seed=traits.x;
      float kind=floor(traits.y);
      float canopy=fract(traits.y);
      float dist=distance(cameraPosition,root.xyz);
      #ifdef BLADES
        float fade=1.-smoothstep(5.8,7.95,dist);
      #elif defined(SHORT_GRASS)
        float fade=(1.-smoothstep(8.+seed*3.,15.9,dist))*step(kind,2.);
        kind=step(.41,fract(seed*23.));
      #else
        float fade=1.-smoothstep(10.+seed*5.,17.+seed*7.,dist);
        if(seed<.2) fade=1.-smoothstep(14.+seed*30.,32.+seed*40.,dist);
        if(seed<.04) fade=1.-smoothstep(31.+seed*450.,72.+seed*600.,dist);
      #endif
      fade*=smoothstep(.65,1.76,dist);
      if(fade<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float phase=dot(base,vec2(.46,.23))-clockTime*1.65;
      float gust=.27+.39*sin(phase)+.31*sin(phase*.57+base.y*.36-clockTime*.61);
      float sway=(gust*(.32+.14*skyState.z)+.036*sin(seed*31.+phase*2.3)+.23*(seed-.5))*(1.-.7*canopy);
      #ifdef BLADES
        float t=position.y;
        float angle=seed*6.283;
        vec2 spread=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*position.xz;
        vec2 offset=spread*min(.55,root.w);
        sway+=.066*sin(phase*2.7+tone*15.);
      #else
        float t=uv.y;
        vec2 side=normalize(vec2(cameraPosition.z-base.y,base.x-cameraPosition.x)+.00001);
        float width=kind>2.5?.42:mix(.59,.83,fract(seed*17.))*smoothstep(.015,.19,root.w);
        #ifdef SHORT_GRASS
          vec2 offset=vec2(.18,.19)+side*position.x*width*1.08;
          offset+=vec2(side.y,-side.x)*t*(.12+.12*fract(seed*27.));
          fade*=.53+.28*fract(seed*39.);
        #else
          width*=1.+.68*smoothstep(12.,23.,dist)+1.37*smoothstep(23.,46.,dist);
          vec2 offset=side*position.x*width;
        #endif
        float across=seed<.5?uv.x:1.-uv.x;
        st=vec2((clamp(across,.012,.988)+kind)*.25,uv.y);
        cutoff=mix(.21,.11,smoothstep(3.,17.,dist))+.13*(1.-fade);
      #endif
      float lift=root.w*t*fade;
      float press=0.;
      #ifdef GAME
        if(dist<15. && t>0.){
          vec2 foot=base;
          #ifdef SHORT_GRASS
            foot+=vec2(.18,.19);
          #elif defined(BLADES)
            foot+=offset*.55;
          #endif
          vec3 bend=contactAt(vec3(foot.x,root.y,foot.y));
          press=bend.z;
          offset+=bend.xy*lift*(.61+.32*t);
          lift*=1.-.91*press*press;
        }
      #endif
      float rise=dot(offset,traits.zw);
      offset+=vec2(1.,.38)*sway*root.w*t*t*(1.-press);
      p=root.xyz+vec3(offset.x,rise+lift,offset.y);
      vec3 mask=land(base);
      float direct=mask.r*(1.-.58*canopy);
      #ifdef GAME
        if(dist<50.) direct*=mix(sunshine(root.xyz+vec3(0.,.2,0.)),1.,smoothstep(37.,50.,dist));
      #endif
      vec3 leaf=normalize(vec3(sin(seed*38.)*.41-traits.z,.87,cos(seed*38.)*.41-traits.w));
      float back=max(0.,dot(normalize(root.xyz-cameraPosition),sun));
      light=daylight(leaf,direct)+vec3(.43,.41,.22)*back*back*t*direct*skyState.x*(1.-skyState.z);
      vec3 grass=meadowTint(base,mask.b);
      if(kind<.5) grass*=vec3(.85,.95,1.06);
      if(kind==2.) grass*=vec3(1.08,.97,1.05);
      if(kind==3.) grass*=vec3(.81,.91,.83);
      float distanceMix=smoothstep(6.,30.,dist);
      vec3 gradient=mix(vec3(.51,.63,.69),vec3(1.39,1.28,1.17),smoothstep(.01,1.,t));
      light*=grass*mix(gradient,vec3(1.16),distanceMix*.77);
      light*=1.-.29*press;
      light*=(.92+.18*fract(seed*15.))*(1.-.32*mask.g);
      light*=1.+.12*(1.-direct)*skyState.x*(1.-skyState.z);
      #ifdef BLADES
        light*=vec3(.96,.95,.89)*tone;
        light+=vec3(.21,.13,.026)*smoothstep(.67,1.18,t)*direct;
      #endif
      // The upper leaves catch the sun in bands as gusts pass through.
      float crest=smoothstep(.53,.97,gust)*smoothstep(.48,.97,t)*direct;
      light+=vec3(.135,.079,.012)*crest;
      light*=cloudLight(base);
      light/=1.+max(vec3(0.),light-.85)*.59;
      vec4 atmosphere=atmosphereAt(p);
      light*=lightTint*atmosphere.w;
      haze=atmosphere.rgb;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,light,haze;
    varying vec2 st;
    varying float cutoff;
    uniform sampler2D meadowMap;
    void main(){
      vec3 color=light;
      float coverage=1.;
      #ifndef BLADES
        vec4 tuft=texture2D(meadowMap,st,-.62);
        if(tuft.a<cutoff*.5) discard;
        coverage=smoothstep(cutoff*.5,cutoff+.28,tuft.a);
        color*=mix(vec3(1.),tuft.rgb/tuft.a,.58);
      #endif
      #ifdef GAME
        if(distance(p,cameraPosition)<8.) color*=1.-shade(p)*(.52-.4*skyState.z)*smoothstep(0.,.13,abs(sun.y));
      #endif
      gl_FragColor=vec4(color+haze,coverage);
    }`,
    { defines: { ...(game ? { GAME: 1 } : {}), ...(close ? { BLADES: 1 } : {}), ...(short ? { SHORT_GRASS: 1 } : {}) },
      alphaToCoverage: !close, side: close ? T.DoubleSide : T.FrontSide },
  )
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = close ? 2 : 3
  mesh.layers.set(1)
  mesh.frustumCulled = false
  scene.add(mesh)
  return {
    append(data, index) {
      const target = geometry.instanceCount++ * 8
      for (let n = 0; n < 8; n++) buffer.array[target + n] = data[index + n]
    },
    reset() {
      geometry.instanceCount = 0
    },
    upload() {
      buffer.clearUpdateRanges()
      if (!geometry.instanceCount) return
      buffer.addUpdateRange(0, geometry.instanceCount * 8)
      buffer.needsUpdate = true
    },
  }
}

export function structure(x, z) {
  return (x >= trestle.start - 1 && x <= trestle.end + 1 && Math.abs(z - trestle.z) < 2.6) ||
    (x >= causeway.start - 1 && x <= causeway.end + 1 && Math.abs(z - causeway.z) < 2.6) ||
    (x > 319 && x < 353 && Math.abs(z - 82) < 3.6) ||
    (x > 364 && x < 384 && Math.abs(z - 82) < 11) ||
    (Math.abs(x - gorgeX) < 14 && z > gorgeZ - 90 && z < gorgeZ + 3) ||
    (x > gorgeX - 11 && x < gorgeX - 3 && Math.hypot(x - gorgeX + 7, z - gorgeZ - 80) < 4)
}

function scatter(i, j, side, canopyAt, density) {
  const random = mulberry32(hash32(i, j))
  const cells = side * side
  const shift = Math.floor(random() * cells)
  const data = new Float32Array(density * 8)
  let offset = 0
  for (let k = 0; k < density; k++) {
    const cell = (k * 137 + shift) % cells
    const x = i * 8 + (cell % side + .1 + .8 * random()) * 8 / side
    const z = j * 8 + (Math.floor(cell / side) + .1 + .8 * random()) * 8 / side
    const seed = (k + random()) / cells
    const size = random()
    const y = height(x, z)
    const bank = y - surfaceLevel(x, z)
    if (bank < .13 || (y > 81 && !inMeadow(x, z)) || structure(x, z)) continue
    // Break up the half-metre texels of the trail mask along the verge.
    const trail = pathAt(x + (size - .5) * .46, z + (random() - .5) * .46)
    if (trail > .14 + size * .47) continue
    const dx = height(x + .65, z) - y, dz = height(x, z + .65) - y
    const slope = dx * dx + dz * dz
    if (slope > .19) continue
    const canopy = canopyAt(x, z)
    const patch = fieldAt(x * .31, z * .31)
    const reed = bank < .66
    if (reed && (patch < .47 || slope > .095)) continue
    const growth = fieldAt(x * .085 + 4, z * .085 + 12)
    const dry = fieldAt(x * .052, z * .052)
    const tall = T.MathUtils.smoothstep(.63 * growth + .37 * patch, .25, .84)
    if (random() < canopy * .52 + Math.max(0, slope - .08) * 3 + trail * .72 + .18 * (1 - tall) ** 3) continue
    const elk = Math.hypot((x + 106) / 14, (z - 59 - (x + 106) * .32) / 7)
    const bankGrass = Math.hypot((x + 10) / 5, (z - 82) / 16)
    const stand = 1 - T.MathUtils.smoothstep(Math.min(elk, bankGrass) + .46 * (patch - .5), .49, 1.14)
    const wild = T.MathUtils.smoothstep(.72 * growth + .28 * patch, .64, .84)
    const heightMix = Math.max(stand, wild) * (1 - T.MathUtils.smoothstep(slope, .035, .14))
    const tallStand = heightMix * (1 - T.MathUtils.smoothstep(canopy, .05, .45)) * (1 - T.MathUtils.smoothstep(trail, 0, .23))
    let h = (.24 + size * .18 + tall * (.21 + size * .31)) * (1 - .48 * canopy) * (1 - trail) ** 2
    let kind = random() < .46 + .5 * canopy - .35 * tall ? 0 : 1
    if (reed) {
      kind = 3
      h = .48 + size * .55 + .5 * tallStand
    } else if (tallStand > 0) {
      h = lerp(h, .94 + .53 * size + .14 * patch, tallStand)
      if (random() < .46 * tallStand) kind = 2
    } else if (random() < (.07 + .54 * dry) * tall && canopy < .36) {
      kind = 2
      h *= 1.25
    }
    data[offset++] = x
    data[offset++] = y - .042
    data[offset++] = z
    // Feather the hard half-metre mask edge with short, scattered growth.
    if (!reed && trail < .05 && (pathAt(x+.39,z) + pathAt(x-.39,z) +
        pathAt(x,z+.39) + pathAt(x,z-.39)) > .45) h *= .28 + size * .49
    data[offset++] = h
    data[offset++] = seed
    data[offset++] = kind + canopy * .999
    data[offset++] = dx / .65
    data[offset++] = dz / .65
  }
  return data.subarray(0, offset)
}

export function groundCover(game, canopyAt) {
  uniforms.meadowMap = { value: meadowAtlas() }
  uniforms.fieldGrain = { value: fieldGrain() }
  const compact = matchMedia('(pointer:coarse)').matches
  const side = compact ? 22 : 27
  const density = side * side
  const cache = new Map()
  const offsets = []
  let capacity = 0
  for (let i = -12; i <= 12; i++) {
    for (let j = -12; j <= 12; j++) {
      const distance = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * 8
      if (distance >= 96) continue
      const fraction = distance < 24 ? 1 : distance < 40 ? .2 : .04
      const count = Math.ceil(density * fraction)
      offsets.push({ i, j, distance, count })
      capacity += count
    }
  }
  offsets.sort((a, b) => a.distance - b.distance)
  const tufts = grassBatch(capacity, 'tufts', game)
  const low = grassBatch(25 * density, 'short', game)
  const detail = grassBatch(9 * density, 'blades', game, compact ? 9 : 23)
  const bounds = new T.Sphere()
  function stream(u, v) {
    for (const tile of offsets) {
      const { i, j, count } = tile
      const key = ((u + i) * 512 + v + j) * (density + 1) + count
      const cell = cache.get(key) ?? plantCell(scatter(u + i, v + j, side, canopyAt, count), 8, 6)
      cache.delete(key)
      cache.set(key, cell)
      tile.cell = cell
    }
    while (cache.size > offsets.length * 1.5) cache.delete(cache.keys().next().value)
  }
  return function update(u, v, changed, view) {
    if (changed) stream(u, v)
    tufts.reset()
    low.reset()
    detail.reset()
    for (const { cell, distance } of offsets) {
      const { box, data } = cell
      if (!data.length || !view.intersectsBox(box)) continue
      for (let i = 0; i < data.length; i += 8) {
        bounds.center.fromArray(data, i)
        const d2 = bounds.center.distanceToSquared(camera.position)
        // Conservative outer edges of the three seed bands in the vertex shader.
        const seed = data[i + 4]
        const far = seed < .04 ? 96 : seed < .2 ? 40 : 24
        if (d2 > far * far) continue
        const h = data[i + 3]
        bounds.center.y += h * .5
        // Cards widen in the distance. Near the player allow for bending on slopes.
        bounds.radius = 1.65 + h * 2
        if (!view.intersectsSphere(bounds)) continue
        tufts.append(data, i)
        if (distance < 16 && d2 < 256 && data[i + 5] < 3) low.append(data, i)
        if (distance === 0 && d2 < 64) {
          bounds.radius = h * 1.42
          if (view.intersectsSphere(bounds)) detail.append(data, i)
        }
      }
    }
    tufts.upload()
    low.upload()
    detail.upload()
  }
}
