import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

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

function harness(equipment) {
  const avatar = equipment.parent
  const hip = avatar.getObjectByName('mixamorigHips')
  const player = avatar.getObjectByName('Mixamo')
  const seat = new T.Group()
  equipment.add(seat)
  const navy = new T.MeshStandardMaterial({ color: 0x183545, roughness: .84 })
  const gold = new T.MeshStandardMaterial({ color: 0xffac25, roughness: .69 })
  function pad(width, height, depth, y, z, tilt, material) {
    const piece = new T.Mesh(new RoundedBoxGeometry(width, height, depth, 3, .05), material)
    piece.position.set(0, y, z)
    piece.rotation.x = tilt
    seat.add(piece)
  }
  pad(.396, .087, .42, -.165, -.06, -.21, navy)
  pad(.352, .46, .145, .057, .159, .215, navy)
  pad(.353, .042, .15, .104, .17, .215, gold)
  pad(.29, .144, .055, .002, .219, .215, navy)
  const up = new T.Vector3(0, 1, 0)
  const axis = new T.Vector3()
  const unit = new T.CylinderGeometry(1, 1, 1, 8)
  function strap(parent, material, radius) {
    const bar = new T.Mesh(unit, material)
    parent.add(bar)
    return (a, b) => {
      axis.subVectors(b, a)
      bar.position.lerpVectors(a, b, .5)
      bar.scale.set(radius, axis.length(), radius)
      bar.quaternion.setFromUnitVectors(up, axis.normalize())
    }
  }
  const sides = [-1, 1].map(sign => {
    const anchor = new T.Vector3(sign * .195, .025, -.08)
    for (const [y, z] of [[-.173, -.228], [.18, .154], [-.165, .071]]) {
      strap(seat, navy, .013)(anchor, new T.Vector3(.16 * sign, y, z))
    }
    const ring = new T.Mesh(new T.TorusGeometry(.028, .008, 6, 14), gold)
    ring.position.copy(anchor)
    ring.rotation.y = Math.PI / 2
    seat.add(ring)
    const support = strap(equipment, navy, .009)
    const handle = strap(equipment, gold, .016)
    const tip = new T.Vector3()
    const bottom = new T.Vector3()
    return (hand, riser) => {
      handle(tip.copy(hand).addScaledVector(up, .062), bottom.copy(hand).addScaledVector(up, -.062))
      support(tip.copy(anchor).multiplyScalar(seat.scale.x).add(seat.position), riser)
    }
  })
  return { seat, sides, hip, player }
}

export function makeGlider(avatar, handPosition) {
  const rig = new T.Group()
  const equipment = new T.Group()
  avatar.add(equipment)
  equipment.add(rig)
  rig.position.set(0, 1.81, -.14)
  const { seat, sides, hip, player } = harness(equipment)
  const lines = []
  const grips = []
  const hand = new T.Vector3()
  const mount = new T.Vector3()
  for (const side of [-1, 1]) {
    const riser = new T.Vector3(side * .53, .47, .22)
    grips.push({ index: lines.length / 3, riser })
    lines.push(side * .33, 0, 0, ...riser.toArray())
    for (const u of [1, 4, 7, 10, 12]) {
      for (const chord of [.2, .77]) lines.push(...riser.toArray(), ...canopy(side * u / 12, chord, -1))
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  const cords = new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x302b29 }))
  cords.frustumCulled = false
  rig.add(sail(), cords)
  return ({ wing, bank }, time) => {
    equipment.visible = wing > 0
    if (!equipment.visible) return
    const lift = T.MathUtils.smoothstep(wing, 0, 1)
    rig.scale.set(lift, wing, wing)
    rig.rotation.x = (1 - lift) * 1.12 + .025 * Math.sin(time * 2.6)
    rig.rotation.z = -bank * .12 + .013 * Math.sin(time * 1.9)
    seat.scale.setScalar(T.MathUtils.smoothstep(wing, 0, .6))
    if (player?.visible) avatar.worldToLocal(hip.getWorldPosition(seat.position))
    else seat.position.set(0, .9, 0)
    rig.updateMatrix()
    for (let i = 0; i < grips.length; i++) {
      const { index, riser } = grips[i]
      avatar.worldToLocal(handPosition(i, hand))
      sides[i](hand, mount.copy(riser).applyMatrix4(rig.matrix))
      rig.worldToLocal(avatar.localToWorld(hand))
      geometry.attributes.position.setXYZ(index, hand.x, hand.y, hand.z)
    }
    geometry.attributes.position.needsUpdate = true
  }
}
