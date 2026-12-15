import * as T from 'three'
import { height, meadowColor, scene, shader, uniforms } from './world.js'
import { hash32, mulberry32 } from './core.js'
import { trestle, causeway } from '../game/blackpine.js'
import { gorgeX, gorgeZ } from '../game/gorge-terrain.js'
import { pathAt } from '../game/regions.js'
import { inMeadow } from '../game/alpine.js'
import { surfaceLevel } from '../game/terrain.js'

function fieldGrain() {
  const random = mulberry32(440)
  const pixels = new Uint8Array(256 * 256)
  for (let i = 0; i < pixels.length; i++) pixels[i] = random() * 256
  const map = new T.DataTexture(pixels, 256, 256, T.RedFormat)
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
  const shades = ['#afbb88', '#c1cb8a', '#99b37d', '#eef2af', '#bfc781', '#8aa478']
  for (let kind = 0; kind < 4; kind++) {
    ctx.save()
    ctx.translate(kind * 256, 0)
    ctx.beginPath()
    ctx.rect(3, 2, 250, 254)
    ctx.clip()
    const reed = kind === 3
    const count = [76, 118, 89, 33][kind]
    const spread = [108, 54, 69, 34][kind]
    for (let i = 0; i < count; i++) {
      const x = 8 + random() * 240
      const bend = (random() - .5) * spread + Math.sin(x * .076 + kind) * 9
      const edge = Math.min(1, x / 45, (256 - x) / 45)
      const length = (90 + random() * 140) * (1 - Math.abs(bend) * .003) * (.44 + .56 * edge)
      const width = [1.24, .78, .93, 2.7][kind] * (.84 + random() * 1.94)
      ctx.fillStyle = shades[Math.floor(random() * shades.length)]
      ctx.globalAlpha = (.7 + random() * .3) * edge
      const foot = 256 - random() * 37
      ctx.beginPath()
      ctx.moveTo(x - width, foot)
      const arch = kind === 0 ? 1.01 : .78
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
      for (let i = 0; i < 7; i++) {
        const x = 25 + random() * 196, y = 12 + random() * 42
        const lean = random() * 50 - 25
        ctx.strokeStyle = '#e3cf83'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x - lean, 254)
        ctx.quadraticCurveTo(x - lean, 92, x, y)
        ctx.stroke()
        ctx.fillStyle = '#dfdfae'
        ctx.beginPath()
        ctx.ellipse(x, y, 1.45, 9, lean * .013, 0, 2 * Math.PI)
        ctx.fill()
      }
    }
    ctx.restore()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.premultiplyAlpha = true
  return texture
}

function blades() {
  const vertices = [], indices = []
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4
    const x = Math.sin(angle), z = Math.cos(angle)
    const h = .58 + .43 * Math.abs(z)
    const root = .19 + .67 * (i % 4) / 3
    const start = vertices.length / 3
    for (const [radius, width, y] of [[root, .019, 0], [root + .065, .011, h * .64]]) {
      vertices.push(x * radius - z * width, y, z * radius + x * width)
      vertices.push(x * radius + z * width, y, z * radius - x * width)
    }
    vertices.push(x * (root + .28), h, z * (root + .28))
    for (const index of [0, 1, 2, 2, 1, 3, 2, 3, 4]) indices.push(start + index)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  return geometry
}

function grassBatch(capacity, layer, game) {
  const close = layer === 'blades'
  const short = layer === 'short'
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8)
  buffer.setUsage(T.DynamicDrawUsage)
  const geometry = new T.InstancedBufferGeometry().copy(close ? blades() : new T.PlaneGeometry(1, 1))
  geometry.setAttribute('root', new T.InterleavedBufferAttribute(buffer, 4, 0))
  geometry.setAttribute('traits', new T.InterleavedBufferAttribute(buffer, 4, 4))
  geometry.instanceCount = 0
  const material = shader(
    `
    attribute vec4 root,traits;
    ${meadowColor}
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
        float fade=1.-smoothstep(4.5,7.95,dist);
      #elif defined(SHORT_GRASS)
        float fade=(1.-smoothstep(6.+seed*3.,15.9,dist))*step(kind,2.);
        kind=step(.41,fract(seed*23.));
      #else
        float fade=1.-smoothstep(8.+seed*4.,17.+seed*7.,dist);
        if(seed<.2) fade=1.-smoothstep(14.+seed*30.,32.+seed*40.,dist);
        if(seed<.04) fade=1.-smoothstep(31.+seed*450.,72.+seed*600.,dist);
      #endif
      if(fade<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float phase=dot(base,vec2(.46,.23))-clockTime*1.65;
      float gust=.28+.41*sin(phase)+.25*sin(phase*.57+base.y*.36+clockTime*.61);
      float sway=(gust*.24+.034*sin(seed*31.+phase*2.3)+.12*(seed-.5))*(1.-.7*canopy);
      #ifdef BLADES
        float t=position.y;
        float angle=seed*6.283;
        vec2 spread=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*position.xz;
        vec2 offset=spread*root.w;
      #else
        float t=uv.y;
        vec2 side=normalize(vec2(cameraPosition.z-base.y,base.x-cameraPosition.x)+.00001);
        float width=kind>2.5?.42:mix(.54,.76,fract(seed*17.))*smoothstep(.02,.28,root.w);
        #ifdef SHORT_GRASS
          vec2 offset=vec2(.21,.21)+side*position.x*width*1.13;
          fade*=.52+.23*fract(seed*39.);
        #else
          width*=1.+.68*smoothstep(12.,23.,dist)+1.37*smoothstep(23.,46.,dist);
          vec2 offset=side*position.x*width;
        #endif
        float across=seed<.5?uv.x:1.-uv.x;
        st=vec2((clamp(across,.012,.988)+kind)*.25,uv.y);
        cutoff=mix(.21,.11,smoothstep(3.,17.,dist))+.13*(1.-fade);
      #endif
      float rise=dot(offset,traits.zw);
      offset+=vec2(1.,.38)*sway*root.w*t*t;
      p=root.xyz+vec3(offset.x,rise+root.w*t*fade,offset.y);
      vec3 mask=land(base);
      float direct=mask.r*(1.-.58*canopy);
      #ifdef GAME
        if(dist<50.) direct*=mix(sunshine(root.xyz+vec3(0.,.2,0.)),1.,smoothstep(37.,50.,dist));
      #endif
      vec3 leaf=normalize(vec3(sin(seed*38.)*.19,.96,cos(seed*38.)*.19));
      float back=max(0.,dot(normalize(root.xyz-cameraPosition),sun));
      light=daylight(leaf,direct)+vec3(.48,.39,.12)*back*back*t*direct*skyState.x*(1.-skyState.z);
      vec3 grass=meadowTint(base,mask.b);
      if(kind<.5) grass*=vec3(.85,.95,1.06);
      if(kind==2.) grass*=vec3(1.13,1.025,1.08);
      if(kind==3.) grass*=vec3(.81,.91,.83);
      float distanceMix=smoothstep(4.,18.,dist);
      vec3 gradient=mix(vec3(.68,.76,.68),vec3(1.75,1.45,1.83),t);
      light*=grass*mix(gradient,vec3(1.24),distanceMix*.82);
      light*=(.93+.14*fract(seed*15.))*(1.-.32*mask.g);
      #ifdef BLADES
        light*=vec3(.80,.87,.60);
      #endif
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
        color*=tuft.rgb/tuft.a;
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
    append(chunk) {
      buffer.array.set(chunk, geometry.instanceCount * 8)
      geometry.instanceCount += chunk.length / 8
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
  const data = new Float32Array(density * 8)
  let offset = 0
  for (let k = 0; k < density; k++) {
    const cell = (k * 137) % cells
    const x = i * 8 + (cell % side + .1 + .8 * random()) * 8 / side
    const z = j * 8 + (Math.floor(cell / side) + .1 + .8 * random()) * 8 / side
    const seed = (k + random()) / cells
    const size = random()
    const y = height(x, z)
    const bank = y - surfaceLevel(x, z)
    if (bank < .13 || (y > 81 && !inMeadow(x, z)) || structure(x, z)) continue
    const trail = pathAt(x, z)
    if (trail > .14 + size * .47) continue
    const dx = height(x + .65, z) - y, dz = height(x, z + .65) - y
    const slope = dx * dx + dz * dz
    if (slope > .19) continue
    const canopy = canopyAt(x, z)
    const patch = .5 + .25 * Math.sin(x * .68 + z * .33) + .25 * Math.sin(z * 1.04 - x * .27)
    const reed = bank < .66
    if (reed && (patch < .47 || slope > .095)) continue
    if (random() < canopy * .70 + Math.max(0, slope - .08) * 3 + trail * .72) continue
    let h = (.26 + size * .22) * (.84 + .41 * patch) * (1 - .46 * canopy) * (1 - trail)
    const dry = .5 + .27 * Math.sin(x * .16 + z * .09) + .23 * Math.cos(z * .18 - x * .07)
    let kind = random() < .24 + .5 * canopy ? 0 : 1
    if (reed) {
      kind = 3
      h = .45 + size * .52
    } else if (random() < .04 + .52 * dry * dry * Math.min(1, bank * .46) && canopy < .36) {
      kind = 2
      h *= 1.16
    }
    if (!reed) h *= .86 + .32 * dry
    data[offset++] = x
    data[offset++] = y - .042
    data[offset++] = z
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
  const side = compact ? 17 : 19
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
  const detail = compact ? null : grassBatch(9 * density, 'blades', game)
  return function update(u, v) {
    tufts.reset()
    low.reset()
    detail?.reset()
    for (const { i, j, distance, count } of offsets) {
      const key = ((u + i) * 512 + v + j) * 512 + count
      const chunk = cache.get(key) ?? scatter(u + i, v + j, side, canopyAt, count)
      cache.delete(key)
      cache.set(key, chunk)
      tufts.append(chunk)
      if (distance < 16) low.append(chunk)
      if (distance === 0) detail?.append(chunk)
    }
    while (cache.size > offsets.length * 1.5) cache.delete(cache.keys().next().value)
    tufts.upload()
    low.upload()
    detail?.upload()
  }
}
