import * as T from 'three'

// Coordinates relative to the brake handles. The outer cells sweep back
// and shorten towards the tips, with the deepest profile near the nose.
function canopy(u, chord, face) {
  const span = Math.sin(u * 1.24) * 3.98
  const taper = 1 - 0.44 * u ** 4
  const rib = Math.abs(Math.sin(u * Math.PI * 12))
  const cap = Math.min(1, (1 - Math.abs(u)) * 24)
  const bulge = Math.sqrt(chord) * (1 - chord) * (0.4 + 0.17 * rib) * cap
  const camber = 0.12 * Math.sin(Math.PI * chord) - 0.22 * chord
  const arch = 3.07 - 1.06 * u ** 2 - 0.53 * u ** 6
  return [span, arch + taper * (camber + face * bulge), (chord - 0.44) * 2.24 * taper + 0.5 * u ** 2]
}

function sail() {
  const positions = [], colors = [], indices = []
  const palette = ['#fff4cb', '#ff5634', '#ffb52e', '#123d4b'].map((c) => new T.Color(c))
  const tint = new T.Color()
  // Split the chord into coloured cloth panels. Each cell has a raised
  // centre, so sunlight catches the seams as the wing banks.
  for (const face of [1, -1]) {
    for (let cell = -12; cell < 12; cell++) {
      const tip = Math.abs(cell + 0.5) / 12
      const panels = [3, 1, 1, 2, 0, 0, 1, 3]
      if (tip > 0.9) panels.fill(3)
      else if (tip > 0.75) panels.fill(2, 2, 6)
      for (let band = 0; band < panels.length; band++) {
        const first = positions.length / 3
        for (let i = 0; i <= 4; i++) {
          const u = (cell + i / 4) / 12
          const stripe = 0.29 + 0.38 * Math.abs(u)
          const cuts = [0, 0.018, 0.09, stripe, stripe + 0.068, stripe + 0.14, 0.85, 0.945, 1]
          for (let j = 0; j < 2; j++) {
            positions.push(...canopy(u, cuts[band + j], face))
            tint.copy(palette[panels[band]]).multiplyScalar(i === 0 || i === 4 ? 0.76 : 1)
            colors.push(tint.r, tint.g, tint.b)
          }
          if (i === 4) continue
          const a = first + 2 * i
          if (face > 0) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
          else indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
        }
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }))
}

export function makeGlider(avatar) {
  const rig = new T.Group()
  avatar.add(rig)
  rig.position.set(0, 1.81, -0.14)
  const lines = []
  for (const side of [-1, 1]) {
    const grip = [side * 0.33, 0, 0]
    const riser = [side * 0.53, 0.47, 0]
    lines.push(...grip, ...riser)
    for (const u of [1, 4, 7, 10, 12]) {
      for (const chord of [0.2, 0.77]) lines.push(...riser, ...canopy(side * u / 12, chord, -1))
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  rig.add(sail(), new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x302b29 })))
  return ({ wing, bank }, time) => {
    rig.visible = wing > 0
    if (!rig.visible) return
    const lift = T.MathUtils.smoothstep(wing, 0, 1)
    rig.scale.set(lift, wing, wing)
    rig.rotation.x = (1 - lift) * 1.12 + 0.025 * Math.sin(time * 2.6)
    rig.rotation.z = -bank * 0.12 + 0.013 * Math.sin(time * 1.9)
  }
}
