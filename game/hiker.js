import { loadModel } from './model.js'
import { runner } from './runner.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { clamp, mulberry32 } from '../src/core.js'
import { height } from '../src/world.js'

const { sin, cos, PI } = Math
const tau = PI * 2
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
function panel(parent, mat, x, y, z, w, h, d, r = 0.005) {
  return mesh(parent, new RoundedBoxGeometry(w, h, d, 2, r), mat, x, y, z)
}
function cord(parent, mat, r, ...points) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
  return mesh(parent, new T.TubeGeometry(curve, points.length * 3, r, 6, false), mat)
}
function refine(rings, steps) {
  const n = rings.length
  if (steps < 2 || n < 3) return rings
  const rows = rings.map((r) => [r[0], r[1], r[2], r[3] ?? 0])
  const tangent = rows[0].map((_, c) => {
    const m = new Array(n)
    for (let k = 0; k < n; k++) {
      if (k === 0) m[k] = rows[1][c] - rows[0][c]
      else if (k === n - 1) m[k] = rows[k][c] - rows[k - 1][c]
      else {
        const a = rows[k][c] - rows[k - 1][c],
          b = rows[k + 1][c] - rows[k][c]
        m[k] = a * b <= 0 ? 0 : (2 * a * b) / (a + b)
      }
    }
    return m
  })
  const out = []
  for (let k = 0; k < n - 1; k++) {
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        t2 = t * t,
        t3 = t2 * t
      out.push(
        rows[k].map(
          (_, c) =>
            (2 * t3 - 3 * t2 + 1) * rows[k][c] +
            (t3 - 2 * t2 + t) * tangent[c][k] +
            (-2 * t3 + 3 * t2) * rows[k + 1][c] +
            (t3 - t2) * tangent[c][k + 1],
        ),
      )
    }
  }
  out.push(rows[n - 1])
  return out
}
function fabric(parent, material, source, folds = 0.003, steps = 3) {
  const rings = refine(source, steps)
  const pos = [],
    uv = [],
    idx = []
  const sides = 32
  const calm = folds * 0.55
  rings.forEach(([y, w, d, z = 0], row) => {
    for (let i = 0; i <= sides; i++) {
      const a = (tau * i) / sides
      const noise = calm * (sin(6 * a + row * 0.27) + 0.62 * cos(9 * a - row * 0.16))
      pos.push(sin(a) * (w + noise), y + calm * 1.65 * sin(a * 3 + row * 0.3), z + cos(a) * (d + noise))
      uv.push(i / sides, row / (rings.length - 1))
      if (i === sides || row === rings.length - 1) continue
      const k = row * (sides + 1) + i
      idx.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1)
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let row = 0; row < rings.length; row++) {
    const a = row * (sides + 1),
      b = a + sides
    const x = n.getX(a) + n.getX(b),
      y = n.getY(a) + n.getY(b),
      z = n.getZ(a) + n.getZ(b)
    const l = Math.hypot(x, y, z) || 1
    n.setXYZ(a, x / l, y / l, z / l)
    n.setXYZ(b, x / l, y / l, z / l)
  }
  return mesh(parent, g, material)
}
function clothPalette() {
  const rng = mulberry32(350)
  const bytes = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < bytes.length; i += 4) {
    const tone = 178 + Math.floor(rng() * 76)
    bytes.set([tone, tone, tone, 255], i)
  }
  const texture = new T.DataTexture(bytes, 128, 128)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(2, 2)
  texture.minFilter = T.LinearMipMapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  const cloth = (color, roughness = 0.83) =>
    new T.MeshStandardMaterial({ color, map: texture, roughness, side: T.DoubleSide })
  return {
    shell: cloth(0xf45318),
    trim: cloth(0xae3411),
    pants: cloth(0x303a3e),
    boot: cloth(0x553c2c),
    rubber: cloth(0x191f21),
    strap: cloth(0x343d38),
    pack: cloth(0x4a625c),
    flap: cloth(0x758477),
    canvas: cloth(0xb99a65),
    ivory: cloth(0xf4e6b8),
    glass: cloth(0x263946, 0.19),
    steel: cloth(0x87979a, 0.31),
  }
}
function backpack(body, c) {
  const bag = group(body, 0, 0.354, 0.176)
  bag.rotation.x = 0.055
  panel(bag, c.strap, 0, 0, 0, 0.365, 0.496, 0.163, 0.065)
  panel(bag, c.pack, 0, 0.012, 0.043, 0.344, 0.464, 0.193, 0.07)
  panel(bag, c.flap, 0, 0.172, 0.055, 0.38, 0.15, 0.232, 0.053)
  panel(bag, c.pack, 0, -0.034, 0.139, 0.244, 0.226, 0.064, 0.041)
  panel(bag, c.strap, 0, 0.046, 0.169, 0.203, 0.012, 0.008)
  panel(bag, c.canvas, 0, 0.003, 0.176, 0.055, 0.043, 0.006)
  panel(bag, c.trim, 0, 0.003, 0.181, 0.028, 0.026, 0.004).rotation.z = 0.77
  for (const s of [-1, 1]) {
    const x = s * 0.122
    cord(
      body,
      c.strap,
      0.028,
      [x, 0.29, 0.18],
      [x, 0.54, 0.138],
      [s * 0.15, 0.56, -0.022],
      [x, 0.445, -0.135],
      [s * 0.174, 0.21, -0.095],
    )
    panel(bag, c.strap, x, 0.05, 0.168, 0.023, 0.26, 0.013)
    panel(bag, c.rubber, x, 0.084, 0.178, 0.041, 0.037, 0.018)
    panel(bag, c.steel, x, 0.085, 0.188, 0.026, 0.009, 0.007)
    panel(bag, c.strap, x, 0.211, 0.071, 0.023, 0.018, 0.158)
    panel(bag, c.pack, s * 0.18, -0.086, 0.05, 0.067, 0.186, 0.127, 0.02)
    panel(bag, c.strap, s * 0.18, -0.054, 0.05, 0.074, 0.022, 0.133)
    panel(bag, c.strap, s * 0.17, 0.066, 0.047, 0.02, 0.018, 0.16)
  }
  mesh(bag, new T.CylinderGeometry(0.036, 0.036, 0.16, 14), c.steel, 0.192, 0.014, 0.055)
  mesh(bag, new T.CylinderGeometry(0.028, 0.028, 0.03, 14), c.rubber, 0.192, 0.105, 0.055)
  const bed = group(bag, 0, -0.21, 0.12)
  bed.rotation.z = PI / 2
  mesh(bed, new T.CylinderGeometry(0.067, 0.067, 0.435, 24), c.canvas)
  for (const s of [-1, 1]) {
    mesh(bed, new T.CylinderGeometry(0.07, 0.07, 0.032, 24), c.strap, 0, s * 0.133)
    mesh(bed, new T.TorusGeometry(0.044, 0.004, 6, 24), c.boot, 0, s * 0.219).rotation.x = PI / 2
  }
  panel(body, c.strap, 0, 0.386, -0.15, 0.25, 0.022, 0.012)
  panel(body, c.rubber, 0.028, 0.386, -0.162, 0.043, 0.035, 0.012)
}
function makeShadow(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(128, 128, 6, 128, 128, 124)
  gradient.addColorStop(0, '#10111beb')
  gradient.addColorStop(0.45, '#1419228c')
  gradient.addColorStop(1, '#181c2300')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  const mat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const shadow = mesh(scene, new T.PlaneGeometry(1.62, 0.92, 12, 8).rotateX(-PI / 2), mat)
  shadow.layers.set(1)
  return (x, z, lift, swim) => {
    shadow.visible = !swim
    mat.opacity = 0.89 / (1 + lift * 1.8)
    shadow.position.set(x + 0.16, 0, z)
    const pos = shadow.geometry.attributes.position
    for (let i = 0; i < pos.count; i++)
      pos.setY(i, height(x + 0.16 + pos.getX(i), z + pos.getZ(i)) + 0.029)
    pos.needsUpdate = true
    shadow.frustumCulled = false
  }
}

// Bake rigid parts of each joint into one textured mesh to limit draw
// calls. Keep the metal and visor finishes separate from the woven fabric.
function batchParts(joint, cloth) {
  const pieces = []
  for (const part of [...joint.children]) {
    if (part.isGroup) {
      batchParts(part, cloth)
      continue
    }
    if (!part.isMesh || part.material.roughness < 0.8) continue
    part.updateMatrix()
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry
    g.applyMatrix4(part.matrix)
    const color = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < color.length; i += 3) part.material.color.toArray(color, i)
    g.setAttribute('color', new T.BufferAttribute(color, 3))
    pieces.push(g)
    joint.remove(part)
  }
  if (pieces.length) mesh(joint, mergeGeometries(pieces), cloth)
}

const climbStride = 1.06

function holdOffset(cycle) {
  const swing = cycle * 2 - 1
  const step = swing < 0 ? 0.5 - cycle * 2 : swing * swing * (3 - 2 * swing) - 0.5
  return step * climbStride / 2
}

// Solve in the plane of the climb. Each limb stays planted for half a
// cycle, then lifts away from the rock to reach the next hold.
function scramblePose(avatar, pelvis, body, head, limbs, angle, phase, weight) {
  const blend = (current, target) => T.MathUtils.lerp(current, target, weight)
  const up = sin(angle)
  const across = cos(angle)
  const sway = sin(phase)
  const hipAlong = 0.39 - 0.032 * cos(2 * phase)
  const hipOut = 0.56
  const back = hipOut * up - hipAlong * across
  avatar.translateZ(back * weight)
  pelvis.position.y = blend(pelvis.position.y, hipAlong * up + hipOut * across)
  const lean = PI / 2 - angle + 0.13
  body.rotation.x = blend(body.rotation.x, -lean)
  body.rotation.y = blend(body.rotation.y, -0.12 * sway)
  body.rotation.z = blend(body.rotation.z, 0.085 * sway)
  head.rotation.x = blend(head.rotation.x, lean * 0.74 + 0.24)
  for (const { side, arm, elbow, thigh, shin, boot } of limbs) {
    const cycle = (phase / tau + (side === 1 ? 0.5 : 0)) % 1
    const lift = Math.max(0, -sin(cycle * tau))
    const along = 0.05 + holdOffset(cycle) - hipAlong
    const out = 0.14 + 0.13 * lift - hipOut
    const knee = Math.acos(clamp(Math.hypot(along, out) / 0.841, 0, 1))
    const leg = Math.atan2(along * across - out * up, -along * up - out * across) + knee
    thigh.rotation.x = blend(thigh.rotation.x, leg)
    shin.rotation.x = blend(shin.rotation.x, -2 * knee)
    boot.rotation.x = blend(boot.rotation.x, Math.min(angle, 0.87) - leg + 2 * knee)

    // The opposite hand reaches while this foot bears weight.
    const reach = 0.99 + holdOffset((cycle + 0.5) % 1) - hipAlong - 0.445 * cos(0.13)
    const palm = 0.055 + 0.1 * Math.max(0, sin(cycle * tau)) - hipOut + 0.445 * sin(0.13)
    const bend = Math.acos(clamp(Math.hypot(reach, palm) / 0.65, 0, 1))
    const aim = Math.atan2(reach * across - palm * up, -reach * up - palm * across)
    arm.rotation.x = blend(arm.rotation.x, lean + aim - bend)
    arm.rotation.z = blend(arm.rotation.z, side * 0.21)
    elbow.rotation.x = blend(elbow.rotation.x, 2 * bend)
  }
}

export function makeHiker(scene) {
  const c = clothPalette()
  const avatar = group(scene),
    original = group(avatar)
  let pelvis = group(original),
    body = group(pelvis)
  const shadow = makeShadow(scene)
  fabric(
    body,
    c.shell,
    [
      [-0.095, 0.05, 0.07],
      [-0.084, 0.18, 0.132],
      [-0.041, 0.199, 0.142],
      [0.008, 0.18, 0.124],
      [0.084, 0.166, 0.123],
      [0.106, 0.18, 0.142],
      [0.16, 0.162, 0.13],
      [0.29, 0.178, 0.14],
      [0.43, 0.208, 0.142],
      [0.504, 0.21, 0.108],
      [0.555, 0.121, 0.09],
      [0.56, 0.025, 0.042],
    ],
    0.006,
  )
  fabric(body, c.strap, [
    [0.043, 0.182, 0.139],
    [0.092, 0.179, 0.137],
  ])
  panel(body, c.rubber, 0, 0.068, -0.143, 0.078, 0.048, 0.016)
  panel(body, c.trim, 0, 0.25, -0.139, 0.017, 0.49, 0.014)
  backpack(body, c)
  let head = group(body, 0, 0.531, -0.02)
  fabric(
    head,
    c.trim,
    [
      [-0.054, 0.129, 0.119],
      [-0.026, 0.155, 0.15],
      [0.021, 0.136, 0.141],
      [0.068, 0.106, 0.105],
    ],
    0.006,
  )
  fabric(
    head,
    c.shell,
    [
      [-0.01, 0.119, 0.103],
      [0.048, 0.129, 0.124],
      [0.095, 0.14, 0.14],
      [0.182, 0.137, 0.151],
      [0.24, 0.122, 0.133],
      [0.291, 0.078, 0.087],
      [0.312, 0.008, 0.016],
    ],
    0.004,
  )
  for (const s of [-1, 1]) {
    cord(
      head,
      c.trim,
      0.003,
      [s * 0.057, 0.011, 0.116],
      [s * 0.077, 0.139, 0.116],
      [s * 0.061, 0.254, 0.094],
      [s * 0.01, 0.305, 0.017],
    )
  }
  panel(head, c.rubber, 0, 0.131, -0.115, 0.216, 0.229, 0.098, 0.048)
  panel(head, c.glass, 0, 0.177, -0.159, 0.204, 0.078, 0.048, 0.024)
  panel(head, c.strap, 0, 0.079, -0.152, 0.172, 0.084, 0.038, 0.024)
  let limbs = []
  for (const side of [-1, 1]) {
    const thigh = group(pelvis, side * 0.098, 0, 0)
    fabric(
      thigh,
      c.pants,
      [
        [-0.465, 0.035, 0.04],
        [-0.422, 0.073, 0.078],
        [-0.39, 0.088, 0.08],
        [-0.334, 0.084, 0.091],
        [-0.264, 0.091, 0.096],
        [-0.14, 0.099, 0.118],
        [-0.062, 0.103, 0.116],
        [0.04, 0.084, 0.087],
        [0.065, 0.03, 0.036],
      ],
      0.005,
    )
    panel(thigh, c.strap, side * 0.086, -0.219, 0.005, 0.043, 0.145, 0.134, 0.02)
    const shin = group(thigh, 0, -0.425, 0)
    fabric(
      shin,
      c.pants,
      [
        [-0.418, 0.061, 0.063],
        [-0.384, 0.076, 0.073],
        [-0.348, 0.06, 0.066],
        [-0.304, 0.074, 0.082],
        [-0.234, 0.071, 0.08, 0.014],
        [-0.16, 0.075, 0.088, 0.013],
        [-0.064, 0.073, 0.079],
        [0, 0.075, 0.075],
        [0.038, 0.045, 0.046],
      ],
      0.005,
    )
    const boot = group(shin, 0, -0.416, 0)
    panel(boot, c.boot, 0, -0.009, -0.056, 0.153, 0.128, 0.274, 0.048)
    panel(boot, c.rubber, 0, -0.064, -0.056, 0.159, 0.044, 0.292, 0.019)
    panel(boot, c.rubber, 0, 0.054, 0, 0.156, 0.086, 0.146, 0.024)
    for (let j = 0; j < 3; j++)
      panel(boot, c.canvas, 0, 0.049 - j * 0.007, -0.066 - j * 0.026, 0.111, 0.009, 0.012)
    const arm = group(body, side * 0.203, 0.449, 0)
    fabric(
      arm,
      c.shell,
      [
        [-0.344, 0.049, 0.047],
        [-0.314, 0.071, 0.077],
        [-0.285, 0.077, 0.075],
        [-0.25, 0.07, 0.074],
        [-0.157, 0.077, 0.079],
        [-0.062, 0.088, 0.085],
        [0.013, 0.086, 0.085],
        [0.054, 0.067, 0.068],
        [0.08, 0.021, 0.01],
      ],
      0.005,
    )
    fabric(arm, c.trim, [
      [-0.15, 0.082, 0.086],
      [-0.108, 0.087, 0.089],
    ])
    const elbow = group(arm, 0, -0.303, 0)
    fabric(
      elbow,
      c.shell,
      [
        [-0.261, 0.048, 0.056],
        [-0.233, 0.064, 0.072],
        [-0.191, 0.063, 0.065],
        [-0.158, 0.072, 0.076],
        [-0.091, 0.075, 0.082],
        [-0.036, 0.077, 0.078],
        [0.035, 0.066, 0.068],
      ],
      0.006,
    )
    panel(elbow, c.rubber, 0, -0.265, 0, 0.105, 0.056, 0.12, 0.017)
    panel(elbow, c.strap, 0, -0.333, 0, 0.092, 0.127, 0.117, 0.029)
    panel(elbow, c.rubber, -side * 0.026, -0.324, -0.05, 0.048, 0.08, 0.056, 0.019)
    limbs.push({ side, thigh, shin, boot, arm, elbow })
  }
  const cloth = c.shell.clone()
  cloth.vertexColors = true
  cloth.color.set(0xffffff)
  batchParts(original, cloth)
  const hiker = { pelvis, body, head, limbs }
  const scout = runner(avatar, { group, mesh, panel, cord, fabric, batchParts })
  let custom = null
  const picker = document.getElementById('modelFile')
  const openModel = document.getElementById('importModel')
  const message = document.getElementById('modelMessage')
  openModel.onclick = () => picker.click()
  picker.onchange = async () => {
    const file = picker.files[0]
    if (!file) return
    openModel.disabled = true
    message.hidden = false
    message.textContent = 'Fitting the character…'
    try {
      const model = await loadModel(file, scout)
      custom?.dispose()
      custom = model
      avatar.add(custom.root)
      select(true)
      scout.root.visible = false
      custom.root.visible = true
      swap.textContent = 'Switch to runner'
      message.hidden = true
      document.getElementById('resume').click()
    } catch (error) {
      message.textContent = 'Could not load this character. ' + error.message
    } finally {
      picker.value = ''
      openModel.disabled = false
    }
  }
  const swap = document.getElementById('outfit')
  function select(useScout) {
    if (custom) custom.root.visible = false
    original.visible = !useScout
    scout.root.visible = useScout
    const rig = useScout ? scout : hiker
    pelvis = rig.pelvis
    body = rig.body
    head = rig.head
    limbs = rig.limbs
    swap.textContent = useScout ? 'Switch to hiker' : 'Switch to runner'
    try {
      localStorage.setItem('alder.outfit', useScout ? 'runner' : 'hiker')
    } catch {}
  }
  let initial = true
  try {
    initial = localStorage.getItem('alder.outfit') !== 'hiker'
  } catch {}
  select(initial)
  swap.onclick = () => {
    select(!scout.root.visible)
    document.getElementById('resume').click()
  }
  let phase = 0,
    pace = 0,
    water = 0,
    lean = 0,
    curl = 0.3
  function pose(
    {
      x,
      y,
      z,
      heading,
      speed,
      lift,
      swim,
      slide: s = 0,
      duck: d = 0,
      hang: h = 0,
      scramble = 0,
      surfaceSpeed = 0,
      impact: k = 0,
      boost: b = 0,
      turn = 0,
      pull = 0,
      vy = 0,
      wing = 0,
      bank = 0,
    },
    time,
    dt,
  ) {
    if (scout.root.visible) {
      scout.wind(time, speed)
      scout.secondary(dt, { speed, pull, vy, turn })
    }
    const fx = sin(heading),
      fz = -cos(heading)
    const grade = (height(x + fx * 0.7, z + fz * 0.7) - height(x - fx * 0.7, z - fz * 0.7)) / 1.4
    lean = T.MathUtils.damp(lean, clamp(Math.atan(grade) * clamp(speed / 2, 0, 1), -0.5, 0.5), 8, dt)
    // As the swimmer stands up in the shallows, ease the hips back
    // down to the riverbed at the same rate as the stroke fades out.
    avatar.position.set(x, swim || lift > 0 ? y : y + water * Math.max(0, -0.18 - y), z)
    avatar.rotation.y = -heading
    avatar.rotation.z = -0.29 * bank * wing
    pace = T.MathUtils.damp(pace, Math.min(1, speed / 0.98), 13, dt)
    water = T.MathUtils.damp(water, swim ? 1 : 0, 9, dt)
    const run = clamp((speed - 2.1) / 3, 0, 1)
    const stride = 1.43 + run * 1.39 + b * 1.27
    const cadence = swim
      ? 0.54 + speed * 0.13
      : (speed / stride) * (1 - s) * (1 - 0.89 * clamp(lift * 4, 0, 1))
    phase += dt * tau * T.MathUtils.lerp(cadence, Math.min(2.5, surfaceSpeed / climbStride), scramble)
    const planted = Math.min(0.47, (0.51 + 0.18 * run) / stride)
    const swing = sin(phase) * pace * (1 - s)
    const breathing = sin(time * 2.5) * 0.005
    const jump = clamp(lift * 3, 0, 1)
    // Lower the pelvis before solving the knees, so crouching or absorbing
    // a landing doesn't push the feet through the ground.
    const hip =
      0.896 + breathing - (0.024 + 0.036 * run) * cos(phase * 2) * pace * (1 - s) - 0.28 * d - 0.12 * k
    pelvis.position.y = T.MathUtils.lerp(hip, 0.078 + 0.024 * sin(3 * time), water)
    pelvis.rotation.x = -water * 1.29
    body.rotation.set(-0.063 - 0.18 * run + breathing, 0.12 * swing, 0.025 * swing + 0.018 * (1 - pace))
    head.rotation.x = 0.075 + water * 1.25 + 0.076 * run
    head.rotation.y = 0.087 * sin(time * 0.83) - 0.08 * swing
    for (const { side, arm, elbow, thigh, shin, boot } of limbs) {
      const a = phase + (side === 1 ? PI : 0)
      // Track travelled distance through the planted portion of each step.
      // After push-off, a smooth return arc brings the foot forward again.
      const cycle = (a / tau) % 1
      const toeOff = 0.5 + planted * 0.5
      const t = cycle >= toeOff ? cycle - toeOff : cycle + 1 - toeOff
      const u = Math.min(1, t / (1 - planted))
      const span = stride * planted
      const trail = (u * (1 - u) ** 6 - (1 - u) * u ** 6) * stride * (1 - planted)
      const footZ = pace * (u < 1 ? span * (0.5 - u * u * (3 - 2 * u)) + trail : stride * (cycle - 0.5))
      const arc = sin(PI * u)
      const footX = side * 0.098
      const gx = x + footX * cos(heading) - footZ * sin(heading)
      const gz = z + footX * sin(heading) + footZ * cos(heading)
      const ground = clamp(height(gx, gz) - height(x, z), -0.14, 0.18)
      const pitch = clamp(
        Math.atan(
          (height(gx + 0.16 * fx, gz + 0.16 * fz) - height(gx - 0.08 * fx, gz - 0.08 * fz)) / 0.24,
        ),
        -0.45,
        0.48,
      )
      const stepLift =
        arc ** 1.4 * (0.116 + 0.29 * run) * (1 + 0.38 * run * cos(PI * u)) * pace +
        jump * (side === 1 ? 0.26 : 0.105)
      const drop = hip - 0.095 - stepLift - ground
      const reach = clamp(Math.hypot(drop, footZ), 0.19, 0.841)
      const bend = Math.acos(reach / 0.841)
      thigh.rotation.x = T.MathUtils.lerp(Math.atan2(-footZ, drop) + bend, 0.15 * sin(2 * a), water)
      shin.rotation.x = T.MathUtils.lerp(-2 * bend, -0.36 + 0.25 * sin(2 * a), water)
      const ankle = pitch * (1 - arc) - arc * (0.16 + 0.52 * run) * pace * (0.55 + cos(PI * u))
      boot.rotation.x = (ankle - thigh.rotation.x - shin.rotation.x) * (1 - water) - 0.65 * water
      arm.rotation.z =
        side * (0.125 + 0.021 * sin(time * 2) + jump * 0.63 + water * (0.98 + 0.92 * cos(a)))
      arm.rotation.x = T.MathUtils.lerp(
        -0.26 + side * swing * (0.45 + 0.38 * run) + side * (1 - pace) * 0.087,
        1.2 + 1.62 * sin(a),
        water,
      )
      elbow.rotation.x = 0.43 + 0.61 * run + 0.16 * pace + 0.38 * water
    }

    pelvis.position.y -= 0.516 * s
    body.rotation.z -= turn * 0.32
    body.rotation.x += 0.47 * s - 0.24 * d - 0.15 * h - 0.14 * k - 0.085 * b
    head.rotation.x -= 0.32 * s - 0.12 * d - 0.06 * b
    const tilt = (clamp(pull / 42, -0.2, 0.3) + lean * 0.55) * (1 - s)
    body.rotation.x -= tilt
    head.rotation.x += tilt * 0.6
    head.rotation.z = -body.rotation.z * 0.5
    for (const { side, arm, elbow, thigh, shin, boot } of limbs) {
      const blend = (v, t, w) => v + (t - v) * w
      const bend = side > 0
      const flight = jump * (1 - h) * (1 - water)
      thigh.rotation.x = blend(thigh.rotation.x, bend ? 1.42 : 0.02, flight)
      shin.rotation.x = blend(shin.rotation.x, bend ? -1.29 : -1.02, flight)
      arm.rotation.x = blend(arm.rotation.x, bend ? -1.1 : 0.65, flight)
      elbow.rotation.x = blend(elbow.rotation.x, bend ? 0.7 : 1.12, flight)
      boot.rotation.x = blend(boot.rotation.x, bend ? -0.18 : 0.45, flight)
      const brace = clamp(-vy / 9, 0, 1) * flight * 0.7
      thigh.rotation.x = blend(thigh.rotation.x, 0.7, brace)
      shin.rotation.x = blend(shin.rotation.x, -0.5, brace)
      boot.rotation.x = blend(boot.rotation.x, -0.2, brace)
      arm.rotation.z += side * brace * 0.25
      thigh.rotation.x = blend(thigh.rotation.x, bend ? 1.89 : 1.25, s)
      shin.rotation.x = blend(shin.rotation.x, bend ? -1.63 : -0.12, s)
      arm.rotation.z += side * (s * 0.58 + h * 0.35)
      arm.rotation.x = blend(arm.rotation.x, bend ? -0.81 : 0.65, s)
      elbow.rotation.x = blend(elbow.rotation.x, 0.35, s)
      arm.rotation.x = blend(arm.rotation.x, 2.6, h)
      elbow.rotation.x = blend(elbow.rotation.x, 0.55, h)
      thigh.rotation.x += (bend ? 0.44 : 0) * h
      boot.rotation.x = blend(boot.rotation.x, -thigh.rotation.x - shin.rotation.x, s)
    }
    if (scramble > 0.001) {
      const angle = Math.atan(Math.max(0.8, grade))
      scramblePose(avatar, pelvis, body, head, limbs, angle, phase, scramble)
    }
    if (wing > 0) {
      const glide = (a, b) => T.MathUtils.lerp(a, b, wing)
      pelvis.position.y = glide(pelvis.position.y, 0.9)
      body.rotation.x = glide(body.rotation.x, 0.08)
      body.rotation.y = glide(body.rotation.y, 0)
      body.rotation.z = glide(body.rotation.z, 0)
      head.rotation.x = glide(head.rotation.x, -0.18)
      for (const { side, arm, elbow, thigh, shin, boot } of limbs) {
        arm.rotation.z = glide(arm.rotation.z, side * 0.23)
        arm.rotation.x = glide(arm.rotation.x, 2.24 - side * bank * 0.12)
        elbow.rotation.x = glide(elbow.rotation.x, 1.06)
        thigh.rotation.x = glide(thigh.rotation.x, 1.17 + side * 0.09 * sin(time * 2.6))
        shin.rotation.x = glide(shin.rotation.x, -1.28)
        boot.rotation.x = glide(boot.rotation.x, -0.14)
      }
    }
    if (limbs[0].fingers) {
      curl = T.MathUtils.damp(
        curl,
        clamp(0.3 + 0.55 * run + 0.35 * s + 0.2 * jump - 0.22 * water + 0.2 * h, 0.12, 1),
        9,
        dt,
      )
      for (const { side, fingers, tips, thumb, thumbTip } of limbs) {
        fingers.rotation.z = -side * curl * 1.05
        tips.rotation.z = -side * curl * 1.3
        thumb.rotation.z = -side * curl * 0.45
        thumbTip.rotation.z = -side * curl * 0.8
      }
    }
    if (custom?.root.visible) custom.pose()
    shadow(x, z, lift, swim)
    return Math.floor(phase / PI + planted)
  }
  return { avatar, pose }
}
