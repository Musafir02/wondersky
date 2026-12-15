import * as T from 'three'
import { scene, camera, shader, groundLighting, height, forest, uniforms } from './world.js'
import { mulberry32 } from './core.js'
import { groundCover } from './grass.js'
import { understory } from './understory.js'
import { clearGorge } from '../game/gorge-terrain.js'
import { clearRegion } from '../game/regions.js'
import { surfaceLevel } from '../game/terrain.js'

function foliageMaterial(game, close) {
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
      #ifdef GAME
        if(mirrorPass<.5){
          width*=smoothstep(2.9,4.6,dist);
          cutoff+=1.-smoothstep(2.9,4.6,dist);
        }
      #endif
      #ifdef CLOSE
        float detail=1.-smoothstep(9.,20.,dist);
        side=mat2(.38,.925,-.925,.38)*side;
        width*=detail*(.83+.15*sin(uv.y*8.+seed*20.));
        index=mod(index+3.,8.);
        cutoff+=.65*(1.-detail);
      #endif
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
      vec3 c=tex.rgb*light/min(1.,tex.a+.19);
      gl_FragColor=vec4(c+haze,1.);
    }`,
    { defines: { ...(game ? { GAME: 1 } : {}), ...(close ? { CLOSE: 1 } : {}) } },
  )
}

function crowns(data, material, bounds) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1, 1, bounds ? 1 : 3))
  geometry.setAttribute('root', new T.InstancedBufferAttribute(data, 4))
  geometry.instanceCount = data.length / 4
  const mesh = new T.Mesh(geometry, material)
  if (bounds) {
    geometry.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
  } else {
    mesh.frustumCulled = false
    mesh.layers.set(1)
  }
  mesh.renderOrder = 1
  scene.add(mesh)
  return geometry
}

function woodMaterial(game) {
  return shader(
    `
    varying vec3 p,n;
    varying vec2 st;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      mat3 basis=mat3(instanceMatrix);
      n=normalize(basis*normal);
      float lengthY=length(basis[1]);
      float radius=length(basis[0]);
      st=uv*vec2(max(1.,radius*7.),lengthY*1.1);
      #ifdef GAME
        if(basis[1].y>2. && distance(cameraPosition.xz,instanceMatrix[3].xz)<3.2 && mirrorPass<.5){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
      #endif
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,n;
    varying vec2 st;
    void main(){
      float direct=land(p.xz).r;
      #ifdef GAME
        direct*=sunshine(p)*(1.-shade(p));
      #endif
      vec3 c=texture2D(barkMap,st).rgb*daylight(normalize(n),direct)*vec3(.83,.71,.58);
      gl_FragColor=vec4(air(c,p),1.);
    }`,
    { defines: game ? { GAME: 1 } : {} },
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
    if (x < -1024 || x >= 1024 || z < -1024 || z >= 1024) return 0
    return data[Math.floor(z + 1024) * size + Math.floor(x + 1024)] / 255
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

export function plants(game = false) {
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
  function plant(x, z, h, seed) {
    const y = height(x, z) - Math.min(.23, h * .035)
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
  const roots = new Float32Array(trees)
  const updateUnderstory = understory(game, canopyAt, stamp)
  const foliage = foliageMaterial(game, false)
  for (const grove of groves.values()) crowns(new Float32Array(grove.roots), foliage, grove.bounds)
  const close = crowns(new Float32Array(1024 * 4), foliageMaterial(game, true))
  const outline = close.getAttribute('root')
  outline.setUsage(T.DynamicDrawUsage)
  const wood = woodMaterial(game)
  const stems = new T.InstancedMesh(new T.CylinderGeometry(.32, 1, 1, 8), wood, 2048)
  const logs = new T.InstancedMesh(new T.CylinderGeometry(.66, 1, 1, 7), wood, 256)
  for (const mesh of [stems, logs]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  const transform = new T.Matrix4()
  let lastX, lastZ
  return function update() {
    const u = Math.floor(camera.position.x / 8), v = Math.floor(camera.position.z / 8)
    if (lastX === u && lastZ === v) return
    lastX = u
    lastZ = v
    scatter(u, v)
    updateUnderstory(u, v)
    stems.count = logs.count = close.instanceCount = 0
    for (let i = u - 6; i <= u + 6; i++) {
      for (let j = v - 6; j <= v + 6; j++) {
        const group = cells.get(i * 512 + j)
        if (!group) continue
        for (const log of group.logs) {
          if (logs.count < logs.instanceMatrix.count) logs.setMatrixAt(logs.count++, log)
        }
        for (const index of group.trees) {
          const x = roots[index], z = roots[index + 1], h = roots[index + 2]
          const dx = x - (u + .5) * 8, dz = z - (v + .5) * 8
          if (dx * dx + dz * dz < 26 ** 2 && close.instanceCount < outline.count) {
            outline.setXYZW(close.instanceCount++, x, z, h, roots[index + 3])
          }
          if (h < 4 || stems.count >= stems.instanceMatrix.count) continue
          const radius = h * .012
          const y = Math.floor(roots[index + 3]) / 64
          transform.makeScale(radius, .65 * h, radius).setPosition(x, y + h * .30, z)
          stems.setMatrixAt(stems.count++, transform)
        }
      }
    }
    outline.needsUpdate = true
    stems.instanceMatrix.needsUpdate = logs.instanceMatrix.needsUpdate = true
  }
}

export function rocks(colliders, contacts) {
  const random = mulberry32(900)
  const geom = new T.DodecahedronGeometry(1, 1)
  const pos = geom.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const d = 1 + 0.14 * Math.sin(6 * x + 4 * y) * Math.cos(z * 5)
    pos.setXYZ(i, x * d, Math.min(0.74 + 0.11 * Math.sin(x * 6 + z * 2), y * d) + x * 0.21, z * d)
  }
  geom.computeVertexNormals()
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
    ${groundLighting}
    void main(){
      if(mirrorPass>.5 && p.y<0.) discard;
      vec2 uv=p.xz+vec2(.43,.67)*p.y;
      vec3 tex=mix(texture2D(rockMap,uv*.52).rgb,texture2D(rockMap,vec2(p.x+p.z,p.y)*.63).rgb,.63);
      float grain=texture2D(cragMap,uv*.39).r;
      float detail=(1.-smoothstep(6.,32.,distance(p,cameraPosition)))*(1.-mirrorPass);
      float wet=1.-smoothstep(.04,.42,p.y);
      float relief=(tex.g-.45)*.013+(grain-.5)*.006;
      float roughness=mix(.65+.24*grain,.3,wet);
      vec3 base=mix(tex,tex.ggg,.63)*(.55+grain);
      float direct=land(p.xz).r;
      #ifdef GAME
        direct*=sunshine(p)*(1.-shade(p));
      #endif
      vec3 c=shadeGround(base,p,normalize(n),relief,roughness,direct,detail);
      c*=mix(.37,1.,ao)*mix(.54,1.,smoothstep(.04,.39,p.y));
      gl_FragColor=vec4(air(c,p),1.);
    }`,
    { defines: colliders ? { GAME: 1 } : {} },
  )
  const boulders = new T.InstancedMesh(geom, mat, 16000)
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
    for (const matrices of bins.values()) {
      const mesh = new T.InstancedMesh(geom, mat, matrices.length)
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
    return
  }
  boulders.count = count
  scene.add(boulders)
}
