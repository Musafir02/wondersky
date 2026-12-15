import * as T from 'three'
import { scene, camera, shader, groundLighting, height, forest } from './world.js'
import { mulberry32, hash32 } from './core.js'
import { clearGorge, gorgeX, gorgeZ } from '../game/gorge-terrain.js'
import { trestle, causeway } from '../game/blackpine.js'
import { inMeadow } from '../game/alpine.js'
import { pathAt, clearRegion } from '../game/regions.js'

function cards(data, grass, game) {
  const geom = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  geom.setAttribute('root', new T.InstancedBufferAttribute(new Float32Array(data), 4))
  geom.instanceCount = data.length / 4
  const material = shader(
    `
    attribute vec4 root;
    varying vec2 st;
    varying vec3 light;
    varying vec3 p;
    varying float cutoff;
    void main(){
      vec2 base=root.xy;
      float seed=fract(root.w);
      float h=abs(root.z);
      float dist=distance(base,cameraPosition.xz);
      vec2 side=normalize(vec2(cameraPosition.z-base.y,base.x-cameraPosition.x)+.00001);
      vec3 mask=land(base);
      float gust=sin(clockTime*1.35-base.x*.48+base.y*.29)+sin(clockTime*2.3+seed*6.28);
      float offset=position.x*h;
      float wind=gust*uv.y*uv.y*h;
      // Round the canopy across the billboard so the bright side follows the sun.
      vec2 outward=side*position.x;
      vec3 leaf=normalize(vec3(outward.x,.65+.42*uv.y,outward.y));
      float direct=mask.r;
      #ifdef GAME
        vec3 samplePoint=vec3(base.x,floor(root.w)/64.+h*uv.y,base.y);
        direct*=sunshine(samplePoint);
      #endif
      light=daylight(leaf,direct);
      #ifdef GRASS
        float index=floor(seed*4.);
        st=vec2((uv.x+index)*.25,uv.y);
        light*=mix(vec3(.78,.89,.66),vec3(1.04,.98,.91),mask.b);
        light*=.82+.33*fract(seed*17.);
        light*=1.-.65*mask.g;
        cutoff=mix(.28,.06,smoothstep(2.,21.,dist));
        offset*=1.16;
        wind*=.071*(1.-smoothstep(9.,20.,dist));
        float fade=1.-smoothstep(6.+8.*seed,17.+seed*10.,dist);
        h*=fade;
        cutoff=max(cutoff,.77*(1.-fade));
        st=clamp(st,vec2(.003,.012),vec2(.997,.988));
      #else
        #ifdef GAME
          if(dist<3.9 && mirrorPass<.5) h=0.;
        #endif
        float index=floor(seed*8.);
        st=vec2((uv.x+mod(index,4.))*.25,(clamp(uv.y,.008,.992)+1.-floor(index/4.))*.5);
        light*=vec3(1.07,1.12,1.09);
        light*=mix(vec3(.67,.82,.86),vec3(1.1,1.04,.91),fract(seed*197.));
        light*=.74+.36*uv.y;
        cutoff=mix(.39,.15,smoothstep(12.,210.,dist));
        wind*=.002;
        offset*=.50;
      #endif
      vec2 q=base+side*offset+vec2(wind,wind*.27);
      #ifndef GRASS
        q+=vec2(-side.y,side.x)*h*.023;
      #endif
      p=vec3(q.x,floor(root.w)/64.+h*uv.y,q.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec2 st;
    varying vec3 light,p;
    varying float cutoff;
    void main(){
      #ifdef GRASS
        vec4 tex=texture2D(sedgeMap,st);
      #else
        vec4 tex=texture2D(firMap,st);
      #endif
      if(tex.a<cutoff) discard;
      #ifdef GRASS
        vec3 c=tex.rgb*light*clamp(1.37-tex.a*.42,.9,1.2);
      #else
        vec3 c=tex.rgb*light/min(1.,tex.a+.19);
      #endif
      #if defined(GRASS) && defined(GAME)
        c*=1.-shade(p)*(.52-.4*skyState.z)*smoothstep(0.,.13,abs(sun.y));
      #endif
      gl_FragColor=vec4(air(c,p),1.);
    }`,
    { defines: { ...(grass ? { GRASS: 1 } : {}), ...(game ? { GAME: 1 } : {}) } },
  )
  const mesh = new T.Mesh(geom, material)
  mesh.frustumCulled = false
  if (grass) mesh.layers.set(1)
  scene.add(mesh)
  return mesh
}

export function plants(game = false) {
  const trees = []
  const trunks = []
  for (let i = 0; i < forest.length; i += 4) {
    const [x, z, h, seed] = forest.subarray(i, i + 4)
    const y = height(x, z) - 0.23
    trees.push(x, z, h, Math.floor(y * 64) + seed * 0.99)
    if (h > 6) trunks.push({ x, y, z, h, seed })
  }
  cards(trees, false, game)
  const trunkMat = shader(
    `
    varying vec3 p,n;
    varying vec2 st;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      ${game ? 'if(distance(cameraPosition.xz,instanceMatrix[3].xz)<3.9 && mirrorPass<.5){ gl_Position=vec4(2.,2.,2.,1.);return;}' : ''}
      n=normal;
      st=uv*vec2(1.,7.);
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
      vec3 c=texture2D(barkMap,st).rgb*daylight(normalize(n),direct)*.77;
      gl_FragColor=vec4(air(c,p),1.);
    }`,
    { defines: game ? { GAME: 1 } : {} },
  )
  const stems = new T.InstancedMesh(
    new T.CylinderGeometry(0.003, 0.012, 0.46, 9).translate(0, 0.19, 0),
    trunkMat,
    1000,
  )
  stems.frustumCulled = false
  scene.add(stems)
  let previous = ''
  let grass
  const transform = new T.Matrix4()
  return function update() {
    const { x, z } = camera.position
    const u = Math.floor(x / 8),
      v = Math.floor(z / 8)
    const key = u + ',' + v
    if (previous === key) return
    previous = key
    stems.count = 0
    for (const t of trunks) {
      if (Math.abs(t.x - x) > 41 || Math.abs(t.z - z) > 41) continue

      transform.makeScale(t.h, t.h, t.h).setPosition(t.x, t.y, t.z)
      stems.setMatrixAt(stems.count++, transform)
    }
    stems.instanceMatrix.needsUpdate = true
    const tufts = []
    const radius = game ? 3 : 4
    const density = game ? 440 : 790
    for (let i = u - radius; i <= u + radius; i++)
      for (let j = v - radius; j <= v + radius; j++) {
        const random = mulberry32(hash32(i, j))
        for (let k = 0; k < density; k++) {
          const a = (i + random()) * 8,
            b = (j + random()) * 8
          const y = height(a, b),
            seed = random(),
            scale = random()
          if (y < 0.45 + seed * 0.46 || (y > 81 && !inMeadow(a, b)) || Math.abs(height(a + 0.8, b) - y) > 0.5 || pathAt(a, b) > .25 + seed * .47) continue
          if ((a >= trestle.start-1 && a <= trestle.end+1 && Math.abs(b-trestle.z)<2.6) ||
              (a >= causeway.start-1 && a <= causeway.end+1 && Math.abs(b-causeway.z)<2.6) ||
              (a > 319 && a < 353 && Math.abs(b-82)<3.6) ||
              (a > 364 && a < 384 && Math.abs(b-82)<11)) continue
          if (Math.abs(a - gorgeX) < 65 && Math.abs(b - gorgeZ) < 90 &&
              (Math.abs(height(a, b + .8) - y) > .65 ||
              (Math.abs(a - gorgeX) < 14 && b < gorgeZ + 3) ||
              Math.hypot(a - gorgeX + 7, b - gorgeZ - 80) < 4)) continue
          const h =
            (0.24 + 0.43 * scale) *
            (0.82 + 0.21 * Math.sin(a * 1.21 + b * 0.76) + 0.17 * Math.cos(b * 2.7))
          tufts.push(a, b, h, Math.floor((y - 0.063) * 64) + seed * 0.99)
        }
      }
    if (grass) {
      grass.geometry.dispose()
      grass.material.dispose()
      scene.remove(grass)
    }
    grass = cards(tufts, true, game)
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
