import { treeRange } from '../game/quality.js'
import { deferMesh } from './visibility.js'
import * as T from 'three'
import { height, scene, shader, uniforms } from './world.js'
import { mulberry32 } from './core.js'

// Paint a canopy tuft once. The red channel stores pools of sunlit leaves.
function leaves(random) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 384
  const ctx = canvas.getContext('2d')
  for (let i = 0; i < 158; i++) {
    const a = random() * Math.PI * 2, r = 145 * Math.sqrt(random())
    const x = 192 + Math.sin(a) * r, y = 192 + Math.cos(a) * r
    const value = 60 + random() * 100 + (192 - y) * .34
    for (let k = 0; k < 19; k++) {
      const v = value + random() * 49
      ctx.fillStyle = 'rgb(' + v + ',0,0)'
      ctx.beginPath()
      ctx.ellipse(x + random() * 56 - 28, y + random() * 43 - 21, 6 + random() * 10, 5 + random() * 3, random() * 2.6 - 1.3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return new T.CanvasTexture(canvas)
}

function foliage(random) {
  uniforms.leafTuft = { value: leaves(random) }
  return shader(`
    varying vec2 st;
    varying vec3 p, hue;
    void main(){
      st=uv;
      hue=instanceColor;
      vec3 origin=instanceMatrix[3].xyz;
      vec2 size=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
      p=origin+vec3(position.xy*size,0.)*mat3(viewMatrix);
      p.x+=.085*uv.y*sin(clockTime*1.64+p.x*.82+p.z*.57);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    uniform sampler2D leafTuft;
    varying vec2 st;
    varying vec3 p, hue;
    void main(){
      vec4 paint=texture2D(leafTuft,st);
      if(paint.a<.43 || (mirrorPass>.5 && p.y<0.))discard;
      vec2 d=st*2.-1.;
      vec3 n=normalize(vec3(d.x,d.y,.65)*mat3(viewMatrix)+vec3(0.,.37,0.));
      float rim=paint.r+.34*dot(n,lightDirection());
      vec3 tint=mix(hue*vec3(.43,.68,.82),hue,smoothstep(.42,.54,rim));
      tint+=vec3(.24,.16,.045)*smoothstep(.84,.97,rim);
      gl_FragColor=vec4(air(tint*daylight(n,.76),p),1.);
    }`)
}

export function orchard(trees, cull) {
  const random = mulberry32(387)
  const bark = shader(`
    varying vec3 p,n;
    void main(){
      p=(instanceMatrix*vec4(position,1.)).xyz;
      n=normalize(mat3(instanceMatrix)*vec3(normal.x,0.,normal.z));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    varying vec3 p,n;
    void main(){
      if(mirrorPass>.5 && p.y<0.)discard;
      float stripe=texture2D(barkMap,vec2(p.x+p.z,p.y*.23)).g;
      vec3 wood=mix(vec3(.22,.115,.14),vec3(.52,.31,.21),stripe);
      gl_FragColor=vec4(air(wood*daylight(normalize(n),sunshine(p)),p),1.);
    }`, { defines: { GAME: 1 } })
  const leaves = foliage(random)
  const groups = new Map()
  for (const tree of trees) {
    const [x, z, h] = tree
    const key = Math.floor(x / 64) * 256 + Math.floor(z / 64)
    if (!groups.has(key)) groups.set(key, { box: new T.Box3(), trees: [] })
    const group = groups.get(key)
    const y = height(x, z)
    group.box.expandByPoint(new T.Vector3(x - h, y - 1, z - h))
    group.box.expandByPoint(new T.Vector3(x + h, y + h * 1.4, z + h))
    group.trees.push(tree)
  }
  for (const { box, trees } of groups.values()) {
    // Independent seeds keep the tree shapes stable across different approach directions.
    const seed = random() * 4294967296
    deferMesh(scene, box, () => buildOrchard(trees, cull, bark, leaves, mulberry32(seed)))
  }
}

function buildOrchard(trees, cull, bark, leaves, random) {
  const stems = new T.InstancedMesh(new T.CylinderGeometry(.46, 1, 1, 8), bark, trees.length * 17)
  const sprays = new T.InstancedMesh(new T.PlaneGeometry(), leaves, trees.length * 40)
  // Low-poly volumes cast stable shadows independent of the camera-facing leaves.
  const shade = new T.InstancedMesh(new T.IcosahedronGeometry(1), new T.MeshDepthMaterial(), trees.length * 8)
  shade.count = 0
  shade.layers.set(3)
  const axis = new T.Vector3(0, 1, 0)
  const transform = new T.Object3D()
  stems.count = sprays.count = 0
  function limb(from, to, width) {
    const delta = to.clone().sub(from)
    transform.position.lerpVectors(from, to, .5)
    transform.scale.set(width, delta.length() + width * .31, width)
    transform.quaternion.setFromUnitVectors(axis, delta.normalize())
    transform.updateMatrix()
    stems.setMatrixAt(stems.count++, transform.matrix)
  }
  for (const [x, z, h, tone] of trees) {
    const root = new T.Vector3(x, height(x,z) - .34, z)
    const fork = root.clone().add(new T.Vector3(random() - .5, h * .34, random() - .5))
    limb(root, fork, h * .04)
    const color = new T.Color().setRGB(...tone)
    const spin = random() * 6.28
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + spin, reach = h * (.34 - .034 * i) * (.7 + random() * .52)
      const end = root.clone().add(new T.Vector3(Math.sin(a)*reach, h*(.53+.047*i), Math.cos(a)*reach))
      const elbow = fork.clone().lerp(end, .56)
      elbow.y -= .065 * h
      limb(fork, elbow, h * .021)
      limb(elbow, end, h * .011)
      transform.position.copy(end)
      transform.rotation.set(0, 0, 0)
      transform.scale.set(h * .19, h * .12, h * .19)
      transform.updateMatrix()
      shade.setMatrixAt(shade.count++, transform.matrix)
      for (let k = 0; k < 5; k++) {
        const size = h * (k ? .24 + random() * .16 : .52)
        transform.position.copy(end)
        if (k) transform.position.add(new T.Vector3((random()-.5)*.38, (random()-.41)*.24, (random()-.5)*.38).multiplyScalar(h))
        transform.scale.set(size, size * (.54 + random() * .29), 1)
        transform.updateMatrix()
        sprays.setColorAt(sprays.count, color.clone().multiplyScalar(.53 + i * .049 + random() * .21))
        sprays.setMatrixAt(sprays.count++, transform.matrix)
      }
    }
  }
  stems.layers.enable(3)
  scene.add(stems, sprays, shade)
  cull?.(stems)
  // Keep the broad central tuft of each branch. Stagger removal of
  // satellite leaves across branches so the whole crown never switches at once.
  const ranges = [Infinity, 235, 155, 105, 65]
  const range = treeRange()
  cull?.(sprays, {
    padding: .1,
    rangeByInstance: i => (ranges[i % 5] + (Math.floor(i / 5) * 13 % 27)) * range,
  })
  cull?.(shade)
}
