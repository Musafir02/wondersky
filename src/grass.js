import { tier, grassRange, grassReach, grassBlades } from '../game/quality.js'
import { gpuMeadow } from './gpu-meadow.js'
import { cellBounds, plantCell } from './visibility.js'
import * as T from 'three'
import { camera, height, meadowColor, scene, shader, uniforms } from './world.js'
import { mulberry32 } from './core.js'
import { pathAt } from '../game/regions.js'
import { brushShader } from './brush.js'
import { grain, scatter } from './meadow.js'
export { fieldAt, structure } from './meadow.js'

function fieldGrain() {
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
    // Bake the short undergrowth into the foot of the tuft once. This
    // fills gaps between long stems without a second transparent draw.
    if (!reed) {
      ctx.globalAlpha = .72
      ctx.drawImage(canvas, kind * 256, 0, 256, 256, 0, 105, 256, 151)
      ctx.globalAlpha = 1
      // Keep a few long sunlit tips in the card after the mesh flattens.
      const tips = mulberry32(391 + kind)
      for (let i = 0; i < 16; i++) {
        const x = 30 + tips() * 196, lean = (tips() - .5) * 78
        const top = 6 + tips() * 92
        ctx.fillStyle = shades[i % shades.length]
        ctx.beginPath()
        ctx.moveTo(x - 3, 256)
        ctx.quadraticCurveTo(x - 2, 130, x + lean, top)
        ctx.quadraticCurveTo(x + 3, 126, x + 3, 256)
        ctx.fill()
      }
    }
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

// Divide the tuft into independently curved blades. At the 5 m boundary
// they flatten back into one continuous card with exactly the same UVs.
function blades(count) {
  const vertices = [], indices = [], uv = [], bends = []
  const random = mulberry32(362)
  for (let i = 0; i < count; i++) {
    const lean = random() - .5, depth = random() - .5
    const height = .89 + .31 * random()
    const start = vertices.length / 3
    for (const t of [0, .56, 1]) {
      for (const edge of [0, 1]) {
        const u = (i + edge) / count
        vertices.push(u - .5, t - .5, 0)
        uv.push(u, t)
        bends.push(lean, depth, height, edge)
      }
    }
    for (let j = start; j < start + 4; j += 2) {
      indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('bend', new T.Float32BufferAttribute(bends, 4))
  geometry.setIndex(indices)
  return geometry
}

function grassBatch(capacity, game, bladeCount = 0) {
  const close = bladeCount > 0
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
      attribute vec4 bend;
      varying vec3 blade;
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
      float reach=seed<.04?51.+seed*350.:seed<.2?25.+seed*50.:15.+seed*6.;
      float fade=1.-smoothstep(seed<.04?35.:15.,reach,dist);
      fade*=smoothstep(.65,1.76,dist);
      if(fade<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float phase=dot(base,vec2(.46,.23))-clockTime*1.65;
      float gust=.27+.39*sin(phase)+.31*sin(phase*.57+base.y*.36-clockTime*.61);
      float sway=(gust*(.32+.14*skyState.z)+.036*sin(seed*31.+phase*2.3)+.23*(seed-.5))*(1.-.7*canopy);
      float t=uv.y;
      vec2 side=normalize(vec2(cameraPosition.z-base.y,base.x-cameraPosition.x)+.00001);
      float width=kind>2.5?.42:mix(.8,1.12,fract(seed*17.))*smoothstep(.015,.19,root.w);
      width*=1.+.22*(1.-smoothstep(.15,.6,root.w))+.49*smoothstep(14.,23.,dist)+1.2*smoothstep(23.,46.,dist);
      vec2 offset=side*position.x*width;
      float across=seed<.5?uv.x:1.-uv.x;
      st=vec2((clamp(across,.012,.988)+kind)*.25,uv.y);
      cutoff=mix(.21,.11,smoothstep(3.,17.,dist))+.13*(1.-fade);
      float lift=root.w*t*fade;
      if(kind<2.5) lift*=1.+.16*(1.-smoothstep(5.,10.,dist));
      #ifdef BLADES
        float detail=1.-smoothstep(4.,5.,dist);
        // Spread the blades around a fixed world-space root. Taper each
        // ribbon toward its tip, then unfold it into its atlas slice at 5 m.
        float angle=seed*6.283+floor(uv.x*${bladeCount}.0-bend.w+.5)*2.4;
        vec2 radial=vec2(cos(angle),sin(angle));
        float radius=.44+.58*bend.y+(.49+.49*bend.x)*t*t;
        vec2 spread=radial*radius*min(.62,root.w);
        // Short verge grass needs lateral coverage but should stay low.
        spread*=1.+.32*(1.-smoothstep(.16,.54,root.w));
        float span=(1.+.3*bend.y)*width/${bladeCount || 1}.0;
        spread+=side*(bend.w-.5)*span*(3.2-3.18*t);
        offset=mix(offset,spread,detail);
        lift*=mix(1.,bend.z,detail);
        blade=vec3(bend.w,t,detail);
        sway+=detail*.066*sin(phase*2.7+bend.x*15.);
      #endif
      float press=0.;
      #ifdef GAME
        if(dist<15. && t>0.){
          vec2 foot=base;
          #ifdef BLADES
            foot+=offset*.55*detail;
          #endif
          vec3 contact=contactAt(vec3(foot.x,root.y,foot.y));
          press=contact.z;
          offset+=contact.xy*lift*(.61+.32*t);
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
        light*=1.+detail*(.21*bend.w-.055);
        light+=vec3(.21,.13,.026)*smoothstep(.67,1.18,t)*direct*detail;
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
    #ifdef BLADES
      varying vec3 blade;
    #endif
    void main(){
      vec4 tuft=texture2D(meadowMap,st,-.62);
      #ifndef BLADES
        if(tuft.a<cutoff*.5) discard;
      #endif
      float coverage=smoothstep(cutoff*.5,cutoff+.28,tuft.a);
      vec3 pigment=mix(vec3(1.),tuft.rgb/max(.001,tuft.a),.58);
      #ifdef BLADES
        // A tapered central stem keeps the silhouette full up close.
        float axis=abs(blade.x-.5);
        coverage*=1.-blade.z*smoothstep(.31,.5,axis)*(.48+.52*blade.y);
        float stem=blade.z*(1.-smoothstep(.0,.045,axis-.14));
        coverage=max(coverage,stem);
        pigment=mix(pigment,vec3(1.),stem);
      #endif
      if(coverage<=0.) discard;
      #ifdef BLADES
        if(dot(p-cameraPosition,p-cameraPosition)<.42) discard;
      #endif
      vec3 color=light*pigment;
      #ifdef GAME
        if(dot(p-cameraPosition,p-cameraPosition)<64.) color*=1.-shade(p)*(.52-.4*skyState.z)*smoothstep(0.,.13,abs(sun.y));
      #endif
      gl_FragColor=vec4(color+haze,plantCoverage(coverage));
    }`,
    { defines: { ...(game ? { GAME: 1 } : {}), ...(close ? { BLADES: 1 } : {}) },
      alphaToCoverage: true, side: T.FrontSide },
  )
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = close ? 2 : 3
  mesh.layers.set(1)
  mesh.frustumCulled = false
  scene.add(mesh)
  let first, end
  return {
    append(data, index) {
      const target = geometry.instanceCount++ * 8
      const array = buffer.array
      if (array[target] === data[index] && array[target + 2] === data[index + 2] &&
          array[target + 4] === data[index + 4]) return
      first = Math.min(first, target)
      end = target + 8
      for (let n = 0; n < 8; n++) array[target + n] = data[index + n]
    },
    reset() {
      first = buffer.array.length
      end = 0
      geometry.instanceCount = 0
    },
    upload() {
      if (!end) return
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(first, end - first)
      buffer.needsUpdate = true
    },
  }
}

export function groundCover(game, canopyAt) {
  uniforms.meadowMap = { value: meadowAtlas() }
  uniforms.fieldGrain = { value: fieldGrain() }
  const compact = matchMedia('(pointer:coarse)').matches
  const side = Math.min(compact ? 22 : 27, tier(12, 19, 22, 27))
  const density = side * side
  const cache = new Map()
  const offsets = []
  let capacity = 0
  for (let i = -12; i <= 12; i++) {
    for (let j = -12; j <= 12; j++) {
      const distance = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * 8
      if (distance >= grassRange.far) continue
      const fraction = distance < 21 ? 1 : distance < grassRange.reduced ? .2 : .04
      const count = Math.ceil(density * fraction)
      offsets.push({ i, j, distance, count })
      capacity += count
    }
  }
  offsets.sort((a, b) => a.distance - b.distance)
  const preview = game && new URLSearchParams(location.search).get('webgpu') === '1' ? gpuMeadow(capacity) : null
  const tufts = grassBatch(capacity, game)
  const detail = grassBatch(9 * density, game, Math.min(compact ? 9 : 12, grassBlades()))
  const bounds = new T.Sphere()
  const cellKey = (x, z, count) => (x * 512 + z) * (density + 1) + count
  const active = new Set(offsets.map(({ i, j, count }) => cellKey(i, j, count)))
  const shell = new Map()
  for (const { i, j, count } of offsets) {
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        const key = cellKey(a, b, count)
        if (!active.has(key)) shell.set(key, { i: a, j: b, count })
      }
    }
  }
  const boundsFor = cellBounds(height, 8, 6)
  function stream(u, v, chunks, view, hidden) {
    let dirty = false
    function wanted(x, z) {
      const box = boundsFor(x * 8, z * 8)
      return view.intersectsBox(box) && !hidden?.(box)
    }
    for (const tile of offsets) {
      const { i, j, count } = tile
      if (!wanted(u + i, v + j)) {
        if (tile.cell) dirty = true
        tile.cell = null
        continue
      }
      const key = cellKey(u + i, v + j, count)
      const cell = cache.get(key) ?? plantCell(chunks?.take(key) ?? scatter(u + i, v + j, side, canopyAt, count, height, pathAt), 8, 6)
      cache.delete(key)
      cache.set(key, cell)
      if (tile.cell !== cell) dirty = true
      tile.cell = cell
    }
    while (cache.size > offsets.length * 1.5) cache.delete(cache.keys().next().value)
    if (chunks) {
      const jobs = []
      for (const { i, j, count } of shell.values()) {
        const x = u + i, z = v + j
        const key = cellKey(x, z, count)
        if (!cache.has(key) && wanted(x, z)) jobs.push({ key, x, z, side, count })
      }
      chunks.prefetch('grass', jobs)
    }
    return dirty
  }
  return function update(u, v, changed, view, hidden, chunks) {
    const dirty = stream(u, v, chunks, view, hidden)
    const x = camera.position.x / 8 - u - .5
    const z = camera.position.z / 8 - v - .5
    for (const tile of offsets) tile.depth = (tile.i - x) ** 2 + (tile.j - z) ** 2
    offsets.sort((a, b) => a.depth - b.depth)
    tufts.reset()
    detail.reset()
    for (const { cell } of offsets) {
      if (!cell) continue
      const { box, data } = cell
      if (!data.length || !view.intersectsBox(box) || hidden?.(box)) continue
      for (let i = 0; i < data.length; i += 8) {
        bounds.center.fromArray(data, i)
        const d2 = bounds.center.distanceToSquared(camera.position)
        const seed = data[i + 4]
        if (d2 >= grassReach(seed) ** 2 || d2 <= .65 ** 2) continue
        const h = data[i + 3]
        bounds.center.y += h * .5
        bounds.radius = d2 < grassRange.near ** 2 ? .74 + h * 1.22 : (d2 < 144 ? .86 : 1.65) + h * 2
        if (!view.intersectsSphere(bounds)) continue
        const batch = d2 < grassRange.near ** 2 ? detail : tufts
        batch.append(data, i)
      }
    }
    preview?.(offsets.filter(tile => tile.cell), changed || dirty, view, camera)
    tufts.upload()
    detail.upload()
  }
}
