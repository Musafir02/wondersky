import { sampleCanopy } from './meadow.js'
import { cameraView, deferMesh } from './visibility.js'
import { beacon } from '../game/sights.js'
import { orchard } from './orchard.js'
import { conifers } from './conifers.js'
import * as T from 'three'
import { scene, camera, shader, stoneSurface, height, forest, uniforms } from './world.js'
import { mulberry32 } from './core.js'
import { groundCover } from './grass.js'
import { understory } from './understory.js'
import { clearGorge } from '../game/gorge-terrain.js'
import { clearRegion } from '../game/regions.js'
import { surfaceLevel } from '../game/terrain.js'

function foliageMaterial(game) {
  return shader(
    `
    attribute vec4 root;
    varying vec2 st;
    varying vec3 light,haze;
    varying float cutoff;
    void main(){
      vec2 base=root.xy;
      float seed=fract(root.w);
      float h=root.z;
      float dist=distance(base,cameraPosition.xz);
      vec2 side=normalize(vec2(cameraPosition.z-base.y,base.x-cameraPosition.x)+.00001);
      float index=floor(seed*8.);
      float shape=fract(seed*43.);
      float width=.35+.27*shape;
      float skirt=h>8.?.04+.15*fract(seed*107.):0.;
      skirt*=1.-smoothstep(29.,47.,dist);
      float lift=mix(skirt,1.,uv.y);
      float gust=sin(clockTime*1.65-dot(base,vec2(.46,.23)))+.46*sin(clockTime*2.3+seed*6.28);
      float sway=gust*uv.y*uv.y*h*.005;
      cutoff=mix(.40,.16,smoothstep(12.,210.,dist));
      float distant=max(mirrorPass,smoothstep(35.+seed*6.,53.+seed*5.,dist/TREE_RANGE));
      width*=distant;
      cutoff+=.52*(1.-distant);
      st=vec2((clamp(uv.x,.006,.994)+mod(index,4.))*.25,(clamp(uv.y,.008,.992)+1.-floor(index/4.))*.5);
      vec2 q=base+side*position.x*h*width+vec2(sway,sway*.38);
      q+=vec2(-side.y,side.x)*h*.018*uv.y;
      vec3 p=vec3(q.x,floor(root.w)/64.+h*lift,q.y);
      vec2 outward=side*position.x;
      vec3 leaf=normalize(vec3(outward.x,.52+.48*uv.y,outward.y));
      float direct=land(base).r;
      #ifdef GAME
        if(dist<70.) direct*=mix(sunshine(vec3(base.x,p.y,base.y)),1.,smoothstep(45.,70.,dist));
      #endif
      light=daylight(leaf,direct);
      light*=mix(vec3(.65,.86,.86),vec3(1.16,1.17,.92),fract(seed*197.));
      light*=.80+.40*uv.y;
      float rim=max(0.,dot(normalize(p-cameraPosition),sun));
      light+=vec3(.26,.22,.10)*rim*rim*direct*skyState.x*(1.-skyState.z);
      vec4 atmosphere=atmosphereAt(p);
      haze=atmosphere.rgb;
      light*=lightTint*atmosphere.w;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec2 st;
    varying vec3 light,haze;
    varying float cutoff;
    void main(){
      vec4 tex=texture2D(firMap,st);
      if(tex.a<cutoff) discard;
      float value=tex.g/max(.1,tex.a);
      vec3 pigment=mix(vec3(.09,.33,.36),vec3(.41,.69,.38),smoothstep(.12,.55,value));
      vec3 c=pigment*light;
      gl_FragColor=vec4(c+haze,1.);
    }`,
    { defines: game ? { GAME: 1 } : {} },
  )
}

function crowns(data, material, bounds, cull) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  geometry.setAttribute('root', new T.InstancedBufferAttribute(data, 4))
  geometry.instanceCount = data.length / 4
  const mesh = new T.Mesh(geometry, material)
  geometry.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
  mesh.renderOrder = 1
  scene.add(mesh)
  cull?.(mesh)
}

function woodMaterial(game) {
  return shader(
    `
    varying vec3 p,n;
    varying vec2 st;
    uniform vec3 hikerFocus;
    varying float visibility;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      mat3 basis=mat3(instanceMatrix);
      n=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
      float lengthY=length(basis[1]);
      float radius=length(basis[0]);
      st=uv*vec2(max(1.,floor(radius*6.+.5)),lengthY*.67);
      visibility=1.;
      #ifdef GAME
        if(basis[1].y>1. && mirrorPass<.5){
          vec2 ray=hikerFocus.xz-cameraPosition.xz;
          vec3 root=instanceMatrix[3].xyz;
          vec2 delta=root.xz-cameraPosition.xz;
          float t=dot(delta,ray)/max(.01,dot(ray,ray));
          float y=mix(cameraPosition.y,hikerFocus.y,t);
          if(t>-.1 && t<1. && y>root.y-.5 && y<root.y+lengthY+.5){
            visibility=smoothstep(.08,.42,length(delta-t*ray)-radius);
          }
        }
      #endif
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,n;
    varying vec2 st;
    uniform sampler2D barkNormal;
    varying float visibility;
    void main(){
      if(visibility<.05) discard;
      float direct=land(p.xz).r;
      #ifdef GAME
        direct*=sunshine(p)*(1.-shade(p));
      #endif
      vec3 normal=normalize(n);
      vec3 tangent=normalize(cross(vec3(0.,1.,0.),normal)+.0001);
      vec2 groove=texture2D(barkNormal,st).rg*2.-1.;
      normal=normalize(normal+.19*(tangent*groove.x+cross(normal,tangent)*groove.y));
      vec3 bark=mix(vec3(.29,.18,.22),vec3(.52,.32,.24),smoothstep(.34,.51,texture2D(barkMap,st,2.).r));
      float moss=smoothstep(.49,.72,texture2D(cragMap,p.xz*.75+p.y*.23).r)*(1.-smoothstep(.3,1.8,st.y));
      vec3 light=daylight(normal,direct)+vec3(.13,.12,.10)*skyState.x*(1.-direct);
      vec3 c=bark*light*mix(vec3(1.06,.96,.87),vec3(.54,.83,.38),moss);
      gl_FragColor=vec4(air(c,p),plantCoverage(visibility));
    }`,
    { defines: game ? { GAME: 1 } : {}, alphaToCoverage: true },
  )
}

function forestFloor() {
  const size = 2048
  const data = new Uint8Array(size * size)
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  uniforms.canopyMap = { value: map }
  function stamp(worldX, worldZ, radius, strength = 1) {
    const x = worldX + 1024, z = worldZ + 1024
    const left = Math.max(0, Math.floor(x - radius)), right = Math.min(size, Math.ceil(x + radius))
    const top = Math.max(0, Math.floor(z - radius)), bottom = Math.min(size, Math.ceil(z + radius))
    for (let v = top; v < bottom; v++) {
      for (let u = left; u < right; u++) {
        const distance = ((u + .5 - x) ** 2 + (v + .5 - z) ** 2) / (radius * radius)
        const shade = Math.max(0, 1 - distance)
        const index = v * size + u
        data[index] = Math.max(data[index], 255 * shade * shade * strength)
      }
    }
  }
  for (let i = 0; i < forest.length; i += 4) {
    stamp(forest[i], forest[i + 1], Math.min(7, forest[i + 2] * .29))
  }
  map.needsUpdate = true
  function canopyAt(x, z) {
    return sampleCanopy(data, x, z)
  }
  return { canopyAt, stamp }
}

function deadfall(x, z, angle, length, radius) {
  const dx = Math.cos(angle) * length * .5, dz = Math.sin(angle) * length * .5
  const start = new T.Vector3(x - dx, height(x - dx, z - dz), z - dz)
  const end = new T.Vector3(x + dx, height(x + dx, z + dz), z + dz)
  if (Math.abs(end.y - start.y) > .65) return
  for (let i = 0; i <= 4; i++) {
    const point = start.clone().lerp(end, i / 4)
    if (Math.abs(height(point.x, point.z) - point.y) > radius * .65 ||
        clearRegion(point.x, point.z) || clearGorge(point.x, point.z) ||
        point.y < surfaceLevel(point.x, point.z) + .5) return
  }
  const center = start.clone().lerp(end, .5)
  center.y += radius * .56
  const axis = end.sub(start)
  const scale = new T.Vector3(radius, axis.length(), radius)
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize())
  return new T.Matrix4().compose(center, rotation, scale)
}

export function plants(game = false, solids, cull) {
  const { canopyAt, stamp } = forestFloor()
  const scatter = groundCover(game, canopyAt)
  const trees = []
  const cells = new Map()
  const groves = new Map()
  const random = mulberry32(5184)
  function cell(x, z) {
    const key = Math.floor(x / 8) * 512 + Math.floor(z / 8)
    if (!cells.has(key)) cells.set(key, { trees: [], logs: [] })
    return cells.get(key)
  }
  const lime = [.55, .79, .18], jade = [.27, .71, .28], honey = [1, .63, .11], rose = [1, .47, .47]
  const orchardTrees = [
    [-23, 91, 9, lime], [-7, 78, 10, honey], [-39, 60, 10, rose],
    [-9, 44, 9, jade], [-33, 32, 12, honey], [-69, 51, 10, lime],
    [-20, 26, 8, rose], [54, 48, 11, lime], [62, 62, 8, honey],
  ]
  for (const [u,v,h,tone] of [[-22,-3,9,jade],[-16,3,12,lime],[-19,11,7,honey],
    [18,-8,9,lime],[22,-3,7,jade],[9,16,10,honey],[11,21,8,jade]]) {
    orchardTrees.push([beacon.x+u, beacon.z+v, h, tone])
  }
  for (const [x, z, h] of orchardTrees) {
    const y = height(x, z)
    solids?.push({ x, z, r: h * .033, bottom: y - .34, top: y + .45 * h })
  }
  function plant(x, z, h, seed) {
    const y = height(x, z) - Math.min(.23, h * .035)
    solids?.push({ x, z, r: h * .0135, bottom: y, top: y + h })
    if (h > 6 && seed < .28 && y < 60 && x > -360 && x < 80 && z > -45 && z < 160) {
      orchardTrees.push([x, z, h * .86, seed < .02 ? rose : seed < .07 ? honey : seed < .18 ? lime : jade])
      return
    }
    const index = trees.length
    const packed = Math.floor(y * 64) + seed * .99
    trees.push(x, z, h, packed)
    cell(x, z).trees.push(index)
    const key = Math.floor(x / 256) * 16 + Math.floor(z / 256)
    if (!groves.has(key)) groves.set(key, { roots: [], bounds: new T.Box3() })
    const grove = groves.get(key)
    grove.roots.push(x, z, h, packed)
    grove.bounds.expandByPoint(new T.Vector3(x - h * .36, y - .02, z - h * .36))
    grove.bounds.expandByPoint(new T.Vector3(x + h * .36, y + h, z + h * .36))
  }
  for (let i = 0; i < forest.length; i += 4) {
    const x = forest[i], z = forest[i + 1], h = forest[i + 2]
    plant(x, z, h, forest[i + 3])
    if (h < 8 || random() > .33) continue
    const angle = random() * 2 * Math.PI
    const a = x + Math.cos(angle) * 3.6, b = z + Math.sin(angle) * 3.6
    const y = height(a, b)
    if (y < surfaceLevel(a, b) + .55 || y > 81 || clearGorge(a, b) || clearRegion(a, b)) continue
    if (canopyAt(a, b) > .54 || Math.abs(y - height(x, z)) > 1.55) continue
    if (random() < .75) {
      plant(a, b, 1.15 + random() * 2.6, random())
    } else {
      const log = deadfall(a, b, angle + 1.3, 1.7 + random() * 1.2, .09 + random() * .08)
      if (log) cell(a, b).logs.push(log)
    }
  }
  orchard(orchardTrees, cull)
  const roots = new Float32Array(trees)
  const updateUnderstory = understory(game, canopyAt, stamp, solids)
  const foliage = foliageMaterial(game)
  for (const grove of groves.values()) {
    deferMesh(scene, grove.bounds, () => crowns(new Float32Array(grove.roots), foliage, grove.bounds, cull))
  }

  let maxPerCell = 0
  for (const group of cells.values()) maxPerCell = Math.max(maxPerCell, group.trees.length)
  const radiusCells = 9
  const branches = conifers(game, Math.min(trees.length / 4, maxPerCell * (2 * radiusCells + 1) ** 2), cull)
  const wood = woodMaterial(game)
  const trunk = new T.CylinderGeometry(.029, 1, 1, 12, 12, true)
  const pos = trunk.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getY(i) + .5
    const angle = Math.atan2(pos.getX(i), pos.getZ(i))
    const taper = 1 + (.67 + .24 * Math.cos(angle * 5)) * Math.exp(-v * 21)
    pos.setXYZ(i, pos.getX(i) * taper + 1.7 * v * v, v - .033, pos.getZ(i) * taper)
  }
  trunk.computeVertexNormals()
  const stems = new T.InstancedMesh(trunk, wood, 4096)
  const logs = new T.InstancedMesh(new T.CylinderGeometry(.66, 1, 1, 7), wood, 256)
  const shadows = new T.InstancedMesh(trunk, new T.MeshDepthMaterial({ side: T.DoubleSide }), stems.instanceMatrix.count)
  shadows.layers.set(4)
  shadows.frustumCulled = false
  if (game) scene.add(shadows)
  const scale = new T.Vector3()
  for (const mesh of [stems, logs]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  // The depth pass must retain trunks outside the player's view.
  stems.count = logs.count = shadows.count = 0
  const captureShadows = game && cull?.(shadows)
  const captureStems = cull?.(stems)
  const captureLogs = cull?.(logs)
  const transform = new T.Matrix4()
  const cameraChanged = cameraView()
  let lastX, lastZ
  return function update(hidden, chunks) {
    const view = cameraChanged(camera, hidden)
    if (!view) return
    const u = Math.floor(camera.position.x / 8), v = Math.floor(camera.position.z / 8)
    const changed = lastX !== u || lastZ !== v
    scatter(u, v, changed, view, hidden, chunks)
    updateUnderstory(u, v, view, hidden)
    if (!changed) return branches.update(false, view)
    lastX = u
    lastZ = v
    branches.reset()
    stems.count = logs.count = 0
    for (let i = u - radiusCells; i <= u + radiusCells; i++) {
      for (let j = v - radiusCells; j <= v + radiusCells; j++) {
        const group = cells.get(i * 512 + j)
        if (!group) continue
        for (const log of group.logs) {
          if (logs.count < logs.instanceMatrix.count) logs.setMatrixAt(logs.count++, log)
        }
        for (const index of group.trees) {
          const x = roots[index], z = roots[index + 1], h = roots[index + 2]
          const dx = x - (u + .5) * 8, dz = z - (v + .5) * 8
          if (dx * dx + dz * dz >= 70 ** 2) continue
          const packed = roots[index + 3]
          branches.add(x, z, h, packed)
          if (stems.count >= stems.instanceMatrix.count) continue
          const radius = h * .0135
          const y = Math.floor(packed) / 64
          transform.makeRotationY(-(packed - Math.floor(packed)) * 83)
          transform.scale(scale.set(radius, h, radius)).setPosition(x, y, z)
          stems.setMatrixAt(stems.count++, transform)
        }
      }
    }
    branches.update(true, view)
    if (game) {
      shadows.count = stems.count
      shadows.instanceMatrix.array.set(stems.instanceMatrix.array.subarray(0, stems.count * 16))
      if (captureShadows) captureShadows()
      else shadows.instanceMatrix.needsUpdate = true
    }
    if (cull) {
      captureStems()
      captureLogs()
    } else stems.instanceMatrix.needsUpdate = logs.instanceMatrix.needsUpdate = true
    return true
  }
}

function rockShape(detail) {
  const geom = new T.DodecahedronGeometry(1, detail)
  const pos = geom.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const d = 1 + 0.14 * Math.sin(6 * x + 4 * y) * Math.cos(z * 5)
    pos.setXYZ(i, x * d, Math.min(0.74 + 0.11 * Math.sin(x * 6 + z * 2), y * d) + x * 0.21, z * d)
  }
  geom.computeVertexNormals()
  return geom
}

export function rocks(colliders, contacts, cull) {
  const random = mulberry32(900)
  const geom = rockShape(1)
  const coarse = rockShape(0)
  const mat = shader(
    `
    varying vec3 p,n;
    varying float ao;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      // Boulders are stretched independently on each axis.
      mat3 basis=mat3(instanceMatrix);
      vec3 scaleSq=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      n=normalize(basis*(normal/scaleSq));
      ao=smoothstep(-.54,.81,position.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,n;
    varying float ao;
    ${stoneSurface}
    void main(){
      if(mirrorPass>.5 && p.y<0.) discard;
      vec2 uv=p.xz+vec2(.43,.67)*p.y;
      vec3 normal=normalize(n);
      vec3 weights=pow(abs(normal),vec3(4.));
      weights/=dot(weights,vec3(1.));
      vec3 tex=stoneColor(p*.43,weights);
      float grain=texture2D(cragMap,uv*.11,1.).r;
      float moss=smoothstep(.62,.74,normal.y*.55+grain*.58)*(1.-smoothstep(55.,99.,p.y));
      vec3 base=mix(tex,vec3(.42,.68,.34),moss);
      float direct=land(p.xz).r;
      #ifdef GAME
        direct*=sunshine(p)*(1.-shade(p));
      #endif
      vec3 c=base*daylight(normal,direct);
      c*=mix(.61,1.,ao)*mix(.54,1.,smoothstep(.04,.39,p.y));
      gl_FragColor=vec4(air(c,p),1.);
    }`,
    { defines: colliders ? { GAME: 1 } : {} },
  )
  const boulders = !colliders && new T.InstancedMesh(geom, mat, 16000)
  const bins = new Map()
  const o = new T.Object3D()
  let count = 0
  for (let i = 0; i < 43000 && count < 15990; i++) {
    const x = random() * 700 - 350,
      z = random() * 624 - 299
    const y = height(x, z)
    if (y < -1 || (y > 1.2 && y < 19 && random() < 0.967) || (y >= 19 && random() < 0.963)) continue
    const size = 0.09 + random() ** 3 * (y < 1.2 ? 1.21 : 2.15)
    for (let j = 0; j < 6; j++) {
      const a = x + (random() - 0.5) * size * 3.6,
        b = z + (random() - 0.5) * size * 3.6
      const s = size / (1 + j * 1.4)
      o.position.set(a, height(a, b) - s * 0.14, b)
      o.rotation.set(random() * 0.5, random() * 6, random() * 0.4)
      o.scale.set(s * (1 + random()), s * (0.48 + 0.6 * random()), s)
      o.updateMatrix()
      if (colliders) {
        count++
        if (s < 0.13 || clearGorge(a, b) || clearRegion(a, b)) continue
        contacts?.register(a, b, o.rotation.y, o.scale.x, o.scale.z, false)
        if (s > 0.5) colliders.push({ x: a, z: b, r: s * 0.92, top: o.position.y + 0.69 * o.scale.y })
        const key = Math.floor(a / 60) * 100 + Math.floor(b / 60)
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key).push(o.matrix.clone())
      } else boulders.setMatrixAt(count++, o.matrix)
    }
  }
  if (colliders) {
    // Low outcrops leave gaps on the north and south shore for swimmers.
    const shore = []
    for (let i = 0; i < 96; i++) {
      const angle = i * 2.4
      if (Math.abs(Math.sin(angle)) < .28 || Math.cos(angle-.58) < -.91) continue
      const radius = 35 + random() * 11
      const x = beacon.x + Math.sin(angle) * radius
      const z = beacon.z + Math.cos(angle) * radius * 1.27
      const size = .48 + random() * 1.67
      o.position.set(x, height(x,z) - .29 * size, z)
      o.scale.set(1.36 * size, 1.18 * size, size)
      o.rotation.set(.15,angle,.28)
      o.updateMatrix()
      shore.push(o.matrix.clone())
      colliders.push({ x, z, r:size, top:o.position.y + .81 * size })
    }
    bins.set('island', shore)
    geom.computeBoundingBox()
    coarse.computeBoundingBox()
    const local = geom.boundingBox.clone().union(coarse.boundingBox)
    const box = new T.Box3()
    for (const matrices of bins.values()) {
      const bounds = new T.Box3()
      for (const matrix of matrices) bounds.union(box.copy(local).applyMatrix4(matrix))
      deferMesh(scene, bounds, () => {
        const mesh = new T.InstancedMesh(geom, mat, matrices.length)
        matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
        mesh.layers.enable(3)
        scene.add(mesh)
        cull?.(mesh, { rocks: true, coarse })
      })
    }
    return
  }
  boulders.count = count
  scene.add(boulders)
}
