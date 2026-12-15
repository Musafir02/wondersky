import * as T from 'three'

// A second outfit built around the same hip, knee and shoulder pivots.
export function runner(parent, { group, mesh, panel, cord, fabric, batchParts }) {
  const root = group(parent),
    pelvis = group(root),
    body = group(pelvis)
  const color = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.94, side: T.DoubleSide })
  const ink = color(0x171a30),
    navy = color(0x263052),
    aqua = color(0x1ababd),
    gold = color(0xffb329),
    white = color(0xfff4d9),
    jacket = color(0x146083),
    red = color(0xe24426),
    skin = color(0xe99c67),
    hair = color(0x122340),
    shadow = color(0x7d4135)
  const orb = (obj, c, x, y, z, w, h, d) => {
    const g = new T.SphereGeometry(1, 16, 12)
    g.scale(w, h, d)
    return mesh(obj, g, c, x, y, z)
  }
  const trim = (obj, c, y, w, d, len = 0.02) =>
    fabric(
      obj,
      c,
      [
        [y, w, d],
        [y + len, w, d],
      ],
      0,
    )
  // Jacket, waist webbing, split collar and a gold compass rose on the back.
  fabric(
    body,
    jacket,
    [
      [-0.092, 0.12, 0.094],
      [-0.075, 0.19, 0.14],
      [-0.03, 0.19, 0.125],
      [0.08, 0.158, 0.112],
      [0.105, 0.17, 0.119],
      [0.18, 0.161, 0.116],
      [0.28, 0.18, 0.129],
      [0.39, 0.204, 0.142],
      [0.47, 0.202, 0.12],
      [0.5, 0.166, 0.1],
      [0.55, 0.072, 0.068],
    ],
    0.003,
  )
  trim(body, ink, 0.025, 0.18, 0.13, 0.062)
  panel(body, gold, 0, 0.059, -0.132, 0.068, 0.04, 0.015)
  panel(body, navy, 0.157, 0.048, 0.06, 0.091, 0.123, 0.124, 0.022)
  panel(body, white, 0.157, 0.067, 0.126, 0.071, 0.018, 0.008)
  cord(body, white, 0.01, [0, 0.1, -0.115], [0, 0.3, -0.132], [0, 0.4, -0.147], [0, 0.52, -0.092])
  for (const sign of [-1, 1]) {
    cord(body, white, 0.017, [sign * 0.17, 0.445, 0.077], [sign * 0.113, 0.416, 0.119], [0, 0.328, 0.139])
    cord(body, aqua, 0.009, [sign * 0.169, 0.4, 0.085], [sign * 0.118, 0.37, 0.119], [0, 0.285, 0.14])
    cord(
      body,
      white,
      0.015,
      [sign * 0.158, 0.44, -0.08],
      [sign * 0.092, 0.346, -0.128],
      [0, 0.302, -0.139],
    )
    panel(body, gold, 0, 0.324, 0.154, 0.023, 0.156, 0.012).rotation.z = sign * 0.74
  }
  mesh(body, new T.TorusGeometry(0.058, 0.007, 6, 28), gold, 0, 0.325, 0.161)
  trim(body, skin, 0.49, 0.074, 0.073, 0.18)
  fabric(
    body,
    red,
    [
      [0.462, 0.143, 0.147],
      [0.49, 0.161, 0.167],
      [0.533, 0.171, 0.16],
      [0.58, 0.154, 0.125],
      [0.604, 0.107, 0.093],
    ],
    0.007,
  )
  cord(body, gold, 0.009, [-0.14, 0.56, 0.055], [0, 0.516, 0.167], [0.14, 0.558, 0.079])
  // Head, eyes, brows, ears, hair crest and temple streaks.
  const head = group(body, 0, 0.543, -0.026)
  fabric(
    head,
    skin,
    [
      [0.021, 0.016, 0.022, -0.067],
      [0.046, 0.068, 0.087, -0.043],
      [0.093, 0.116, 0.113, -0.025],
      [0.156, 0.132, 0.126, -0.012],
      [0.212, 0.137, 0.133],
      [0.274, 0.112, 0.099],
      [0.3, 0.03, 0.034],
    ],
    0,
  )
  const eyes = []
  for (const sign of [-1, 1]) {
    orb(head, skin, 0.127 * sign, 0.133, 0, 0.027, 0.046, 0.023)
    orb(head, gold, 0.142 * sign, 0.093, -0.009, 0.009, 0.019, 0.009)
    const eye = group(head, 0.052 * sign, 0.14, -0.126)
    eye.rotation.y = -sign * 0.33
    eyes.push(eye)
    orb(eye, ink, 0, 0.003, 0, 0.036, 0.038, 0.012)
    orb(eye, white, 0, -0.001, -0.003, 0.034, 0.033, 0.012)
    orb(eye, ink, -sign * 0.004, 0.001, -0.014, 0.017, 0.03, 0.006)
    orb(eye, aqua, -sign * 0.004, -0.01, -0.019, 0.012, 0.013, 0.003)
    orb(eye, white, 0.001, 0.014, -0.021, 0.006, 0.008, 0.002)
    const brow = group(head, ...eye.position.toArray())
    brow.rotation.y = eye.rotation.y
    cord(
      brow,
      ink,
      0.005,
      [-sign * 0.029, 0.043, 0.002],
      [0.001, 0.055, -0.006],
      [sign * 0.031, 0.056, 0],
    )
    orb(head, hair, 0.115 * sign, 0.166, 0.021, 0.033, 0.072, 0.085)
  }
  cord(head, shadow, 0.003, [-0.033, 0.083, -0.133], [0, 0.076, -0.135], [0.038, 0.087, -0.132])
  orb(head, skin, 0, 0.113, -0.135, 0.012, 0.015, 0.013)
  orb(head, hair, 0, 0.211, 0.038, 0.159, 0.143, 0.154)
  const rig = group(head, 0, 0.2, 0.035)
  // Locks in millimetres relative to the crown pivot. The wider roots
  // overlap the scalp, with narrower tips following each curved section.
  const blue = color(0x204473),
    indigo = color(0x19335c)
  function lock(mat, from, mid, end, radius) {
    const [a, b, c] = [from, mid, end].map((v) => new T.Vector3(...v).multiplyScalar(0.001))
    const curve = new T.QuadraticBezierCurve3(a, b, c)
    const g = new T.TubeGeometry(curve, 9, radius * 0.001, 8, false)
    const pos = g.attributes.position
    for (let i = 0; i <= 9; i++) {
      const t = i / 9
      const center = curve.getPointAt(t)
      const k = 0.014 + (0.88 + 0.72 * t) * (1 - t) ** 0.83
      for (let j = 0; j <= 8; j++) {
        const n = i * 9 + j
        const v = new T.Vector3().fromBufferAttribute(pos, n).lerp(center, 1 - k)
        pos.setXYZ(n, v.x, v.y, v.z)
      }
    }
    g.computeVertexNormals()
    mesh(rig, g, mat)
  }
  // A short undercut behind each ear, swept into a layered back.
  for (const s of [-1, 1]) {
    lock(hair, [s * 95, 52, -51], [s * 146, 30, -105], [s * 130, -73, -108], 38)
    lock(indigo, [s * 106, 78, -25], [s * 193, 52, -32], [s * 166, -25, 53], 43)
    lock(hair, [s * 104, 25, 15], [s * 178, -12, 33], [s * 165, -73, 114], 40)
    lock(indigo, [s * 76, 86, 10], [s * 161, 93, 86], [s * 175, 8, 149], 45)
    lock(hair, [s * 78, 53, 74], [s * 177, 35, 128], [s * 135, -60, 160], 47)
    lock(indigo, [s * 45, 29, 89], [s * 127, -13, 179], [s * 91, -106, 143], 41)
    lock(hair, [s * 31, 13, 79], [s * 56, -71, 176], [s * 53, -122, 88], 38)
    lock(hair, [s * 57, 112, 27], [s * 105, 134, 118], [s * 112, 73, 187], 50)
    lock(indigo, [s * 34, 77, 87], [s * 105, 86, 188], [s * 44, -22, 195], 48)
  }
  lock(hair, [0, 18, 112], [17, -18, 185], [-28, -99, 160], 51)
  lock(hair, [-37, 89, 70], [-30, 145, 181], [35, 60, 214], 52)
  lock(indigo, [-70, 85, -35], [-18, 219, 46], [69, 151, 159], 51)
  lock(hair, [54, 78, -27], [105, 177, 60], [153, 117, 126], 44)
  lock(blue, [-20, 130, -11], [16, 212, 0], [93, 191, 39], 26)
  lock(hair, [-6, 122, 34], [-51, 231, 61], [-96, 182, 104], 26)
  // Asymmetric fringe with a narrow turquoise streak swept over the temple.
  lock(hair, [-47, 89, -43], [-121, 98, -116], [-106, -18, -147], 46)
  lock(indigo, [27, 104, -39], [-56, 131, -149], [-83, 18, -167], 50)
  lock(hair, [21, 90, -78], [-23, 68, -162], [-7, -12, -187], 36)
  lock(blue, [27, 112, -46], [16, 96, -158], [45, 8, -165], 32)
  lock(hair, [23, 102, -59], [85, 68, -151], [96, -14, -141], 44)
  lock(indigo, [38, 124, -11], [124, 129, -102], [162, 5, -85], 44)
  lock(aqua, [64, 137, -46], [132, 129, -114], [154, 42, -105], 13)
  lock(aqua, [92, 134, 37], [159, 133, 81], [162, 90, 133], 11)

  const limbs = []
  for (const side of [-1, 1]) {
    const thigh = group(pelvis, side * 0.096, 0, 0),
      shin = group(thigh, 0, -0.425, 0),
      boot = group(shin, 0, -0.416, 0)
    fabric(
      thigh,
      navy,
      [
        [-0.48, 0.023, 0.037],
        [-0.423, 0.071, 0.073],
        [-0.36, 0.08, 0.087],
        [-0.328, 0.088, 0.093],
        [-0.3, 0.084, 0.098],
        [-0.16, 0.096, 0.107],
        [-0.037, 0.101, 0.117],
        [0.05, 0.078, 0.087],
        [0.075, 0.03, 0.02],
      ],
      0.003,
    )
    trim(thigh, ink, -0.293, 0.096, 0.104, 0.052)
    trim(thigh, aqua, -0.258, 0.097, 0.106, 0.012)
    cord(
      thigh,
      white,
      0.012,
      [side * 0.103, -0.068, 0],
      [side * 0.101, -0.176, 0],
      [side * 0.092, -0.249, 0],
    )
    fabric(
      shin,
      ink,
      [
        [-0.42, 0.055, 0.06],
        [-0.35, 0.061, 0.061],
        [-0.224, 0.073, 0.079, 0.013],
        [-0.16, 0.079, 0.081, 0.012],
        [-0.031, 0.07, 0.071],
        [0.024, 0.064, 0.065],
        [0.056, 0.022, 0.02],
      ],
      0.002,
    )
    trim(shin, white, -0.31, 0.073, 0.08, 0.085)
    trim(shin, gold, -0.258, 0.074, 0.081, 0.021)
    fabric(
      boot,
      white,
      [
        [-0.105, 0.03, 0.045, -0.02],
        [-0.08, 0.068, 0.075, -0.005],
        [-0.03, 0.078, 0.074, -0.008],
        [0.03, 0.078, 0.064, -0.012],
        [0.09, 0.073, 0.05, -0.026],
        [0.15, 0.06, 0.038, -0.037],
        [0.195, 0.038, 0.026, -0.045],
        [0.215, 0.012, 0.012, -0.05],
      ],
      0,
    ).rotation.x = -Math.PI / 2
    panel(boot, ink, 0, -0.071, -0.056, 0.164, 0.034, 0.324, 0.016)
    for (let i = 0; i < 6; i++) panel(boot, navy, 0, -0.092, -0.17 + i * 0.05, 0.15, 0.01, 0.024, 0.004)
    orb(boot, aqua, 0, -0.05, -0.184, 0.046, 0.03, 0.04)
    panel(boot, aqua, 0, 0.029, 0.024, 0.158, 0.128, 0.119, 0.029)
    panel(boot, aqua, 0, -0.026, 0.084, 0.12, 0.074, 0.02, 0.01)
    panel(boot, gold, 0, 0.028, 0.087, 0.068, 0.031, 0.012)
    panel(boot, ink, 0, 0.02, -0.07, 0.05, 0.03, 0.09, 0.012)
    for (let i = 0; i < 4; i++) {
      const lace = panel(
        boot,
        navy,
        0,
        0.056 - i * 0.012,
        -0.048 - i * 0.025,
        0.112 - i * 0.006,
        0.008,
        0.012,
        0.003,
      )
      lace.rotation.x = -0.28
    }
    const arm = group(body, side * 0.202, 0.443, 0),
      elbow = group(arm, 0, -0.303, 0)
    fabric(
      arm,
      skin,
      [
        [-0.347, 0.025, 0.02],
        [-0.311, 0.051, 0.053],
        [-0.25, 0.053, 0.065],
        [-0.197, 0.066, 0.07],
        [-0.092, 0.074, 0.074],
        [0, 0.073, 0.076],
      ],
      0.001,
    )
    fabric(
      arm,
      white,
      [
        [-0.186, 0.074, 0.077],
        [-0.144, 0.096, 0.094],
        [-0.122, 0.089, 0.098],
        [-0.055, 0.093, 0.096],
        [0.019, 0.087, 0.083],
        [0.06, 0.069, 0.067],
        [0.087, 0.018, 0.018],
      ],
      0.004,
    )
    trim(arm, jacket, -0.189, 0.082, 0.085, 0.03)
    trim(arm, gold, -0.16, 0.092, 0.096, 0.012)
    panel(arm, aqua, side * 0.09, -0.062, 0, 0.011, 0.074, 0.063).rotation.x = 0.72
    fabric(
      elbow,
      ink,
      [
        [-0.263, 0.042, 0.044],
        [-0.202, 0.052, 0.053],
        [-0.083, 0.061, 0.065],
        [-0.011, 0.057, 0.057],
        [0.036, 0.034, 0.043],
      ],
      0.001,
    )
    trim(elbow, aqua, -0.096, 0.065, 0.069, 0.055)
    trim(elbow, gold, -0.235, 0.057, 0.059, 0.033)
    panel(elbow, navy, 0, -0.264, 0, 0.1, 0.05, 0.112, 0.02)
    const wrist = group(elbow, 0, -0.262, 0)
    panel(wrist, skin, 0, -0.04, 0, 0.04, 0.08, 0.09, 0.016)
    panel(wrist, navy, side * 0.023, -0.04, 0, 0.012, 0.072, 0.092, 0.005)
    panel(wrist, gold, side * 0.03, -0.035, 0, 0.004, 0.012, 0.09, 0.002)
    const knuckle = group(wrist, 0, -0.078, 0)
    const fingers = group(knuckle)
    const tips = group(fingers, 0, -0.034, 0)
    const finger = (parent, z, top, len, r) =>
      mesh(parent, new T.CapsuleGeometry(r, len - 2 * r, 2, 8), skin, 0, top - len / 2, z)
    for (const [z, far, r] of [
      [-0.031, 0.031, 0.0105],
      [-0.011, 0.034, 0.0105],
      [0.011, 0.031, 0.0102],
      [0.031, 0.025, 0.0092],
    ]) {
      finger(fingers, z, 0.004, 0.04, r)
      finger(tips, z, 0.004, far, r * 0.94)
    }
    const thumb = group(wrist, -side * 0.02, -0.026, -0.036)
    thumb.rotation.x = 0.62
    finger(thumb, 0, 0.004, 0.036, 0.0118)
    const thumbTip = group(thumb, 0, -0.032, 0)
    finger(thumbTip, 0, 0.004, 0.03, 0.011)
    limbs.push({ side, arm, elbow, thigh, shin, boot, fingers, tips, thumb, thumbTip })
  }
  const ramp = new T.DataTexture(new Uint8Array([78, 108, 206, 255]), 4, 1, T.RedFormat)
  ramp.needsUpdate = true
  const cel = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, side: T.DoubleSide })
  batchParts(root, cel)
  // Extruded hulls trace the silhouette without a full-screen edge pass.
  const outline = new T.MeshBasicMaterial({ side: T.BackSide, color: 0x11182c })
  const shapes = []
  root.traverse((o) => {
    if (o.isMesh) shapes.push(o)
  })
  for (const item of shapes) {
    const g = item.geometry.clone(),
      a = g.attributes.position,
      n = g.attributes.normal
    for (let i = 0; i < a.count; i++)
      a.setXYZ(
        i,
        a.getX(i) + n.getX(i) * 0.0021,
        a.getY(i) + n.getY(i) * 0.0021,
        a.getZ(i) + n.getZ(i) * 0.0021,
      )
    mesh(item, g, outline)
  }
  const tails = [0, 1].map((i) => {
    const ribbon = mesh(body, new T.PlaneGeometry(1, 1, 1, 15), i ? gold : red)
    ribbon.frustumCulled = false
    return ribbon.geometry
  })
  function wind(time, speed) {
    const blink = Math.max(0, 1 - Math.abs((time % 4.7) - 3.27) / 0.082)
    for (const eye of eyes) eye.scale.y = 1 - 0.94 * blink
    const flow = Math.min(1, speed / 6)
    tails.forEach((g, k) => {
      const a = g.attributes.position
      for (let i = 0; i < a.count; i++) {
        const t = Math.floor(i / 2) / 15,
          width = ((i % 2) - 0.5) * (0.103 - k * 0.046)
        const ripple = Math.sin(t * 8 - time * (4 + flow * 7) + k)
        a.setXYZ(
          i,
          -0.111 + width - t * (0.14 + 0.09 * k + 0.088 * Math.sin(time * 3 - t * 4)),
          0.535 - t * (0.55 - 0.18 * k) * (1 - 0.82 * flow) + t * 0.053 * ripple + width * 0.35,
          0.135 + t * (0.15 + 0.46 * flow - 0.09 * k) + 0.025 * t * ripple,
        )
      }
      a.needsUpdate = true
      g.computeVertexNormals()
    })
  }
  const spring = { x: 0, vx: 0, z: 0, vz: 0 }
  function secondary(dt, p) {
    const n = Math.max(1, Math.ceil(dt / 0.012)),
      h = dt / n
    const tx = T.MathUtils.clamp(p.speed * 0.05 + p.pull * 0.012 - p.vy * 0.025, -0.4, 0.75)
    const tz = T.MathUtils.clamp(p.turn * 0.3, -0.35, 0.35)
    for (let i = 0; i < n; i++) {
      spring.vx += (260 * (tx - spring.x) - 19 * spring.vx) * h
      spring.x += spring.vx * h
      spring.vz += (260 * (tz - spring.z) - 19 * spring.vz) * h
      spring.z += spring.vz * h
    }
    rig.rotation.x = -spring.x * 0.24
    rig.rotation.z = spring.z * 0.45
  }
  return { root, pelvis, body, head, limbs, wind, secondary }
}
