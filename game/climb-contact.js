import { Vector3 } from 'three'

export function climbContact(root, height) {
  function triangleHeight(x, z) {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x - i, v = z - j
    const b = height(i, j + 1), c = height(i + 1, j)
    return u + v <= 1
      ? height(i, j) * (1 - u - v) + b * v + c * u
      : height(i + 1, j + 1) * (u + v - 1) + b * (1 - u) + c * (1 - v)
  }
  const probes = []
  function add(name, radius) {
    const bone = root.getObjectByName('mixamorig' + name)
    probes.push({ bone, radius, point: new Vector3() })
  }
  add('Hips', .14)
  add('Spine2', .14)
  add('Head', .12)
  for (const side of ['Left', 'Right']) {
    add(side + 'Leg', .075)
    add(side + 'Foot', .065)
    add(side + 'ToeBase', .04)
    add(side + 'Toe_End', .025)
    add(side + 'Hand', .055)
    add(side + 'HandMiddle3', .02)
    add(side + 'ForeArm', .06)
  }
  const normal = new Vector3()
  const offset = new Vector3()
  const previous = new Vector3(Infinity, 0, 0)
  return function adjust(avatar, player, grade, deck, dt) {
    const { x, z, grounded, climb, scramble } = player
    if (deck || (!grounded && !climb) || previous.distanceToSquared(avatar.position) > 9) offset.set(0, 0, 0)
    previous.copy(avatar.position)
    const wall = root.userData.motion === 'Climbing Up Wall' || root.userData.motion === 'Climbing Down Wall'
    offset.multiplyScalar(Math.exp(-dt * 13))
    if (!deck && (climb || (grounded && (wall || scramble > .02 || Math.abs(grade) > .85)))) {
      const r = .36
      normal.set(height(x - r, z) - height(x + r, z), 2 * r, height(x, z - r) - height(x, z + r)).normalize()
      avatar.updateMatrixWorld(true)
      for (const probe of probes) probe.point.setFromMatrixPosition(probe.bone.matrixWorld)
      const intersects = distance => {
        const dx = normal.x * distance, dy = normal.y * distance, dz = normal.z * distance
        for (const { point, radius } of probes) {
          if (triangleHeight(point.x + dx, point.z + dz) + radius / Math.max(.25, normal.y) > point.y + dy) return true
        }
        return false
      }
      let lo = 0, hi = .85
      if (intersects(0)) {
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) * .5
          if (intersects(mid)) lo = mid
          else hi = mid
        }
        const distance = Math.max(hi, offset.dot(normal))
        offset.copy(normal).multiplyScalar(distance)
      }
    }
    avatar.position.add(offset)
  }
}
