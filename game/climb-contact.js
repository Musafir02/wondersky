import { MathUtils, Quaternion, Vector3 } from 'three'

const { clamp, smoothstep } = MathUtils

function rockSurface(height) {
  return (x, z, normal) => {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x - i, v = z - j
    const b = height(i, j + 1), c = height(i + 1, j)
    if (u + v <= 1) {
      const a = height(i, j)
      normal?.set(a - c, 1, a - b).normalize()
      return a + (c - a) * u + (b - a) * v
    }
    const d = height(i + 1, j + 1)
    normal?.set(b - d, 1, c - d).normalize()
    return d + (b - d) * (1 - u) + (c - d) * (1 - v)
  }
}

function fitLimb({ upper, lower, end, tip, radius }, surface) {
  const bones = [upper, lower, end]
  const original = bones.map(() => new Quaternion())
  const [base, joint, animated, pad, tipOffset, target, direction, bend, outward, knee] =
    Array.from({ length: 10 }, () => new Vector3())
  const [hold, from, goal, candidate, surfaceNormal, trial, tangent] =
    Array.from({ length: 7 }, () => new Vector3())
  const nextPad = new Vector3(), nextBase = new Vector3()
  const rotation = new Quaternion(), parent = new Quaternion(), aim = new Quaternion(), local = new Quaternion()
  const oldDirection = new Vector3(), newDirection = new Vector3()
  const animatedAxis = new Vector3(), animatedBend = new Vector3()
  const tipFraction = .6
  let planted = false, swing = 1, adjusted = false

  function pointOnRock(point, x, z, gap = radius) {
    const y = surface(x, z, surfaceNormal)
    point.set(x, y, z).addScaledVector(surfaceNormal, gap)
    point.y = Math.max(point.y, surface(point.x, point.z) + gap * .65)
  }

  function projectToFace(point, wall) {
    let lo = -1.35, hi = 1.35
    for (let i = 0; i < 12; i++) {
      const distance = (lo + hi) * .5
      trial.copy(point).addScaledVector(wall, distance)
      if (trial.y > surface(trial.x, trial.z)) hi = distance
      else lo = distance
    }
    trial.copy(point).addScaledVector(wall, hi)
  }

  function findHold(wall, reach, minReach, advance) {
    nextPad.copy(pad).addScaledVector(advance, .8)
    nextBase.copy(base).add(advance)
    projectToFace(nextPad, wall)
    let score = Infinity
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        pointOnRock(candidate, trial.x + x * .09, trial.z + z * .09)
        target.copy(candidate).sub(tipOffset)
        const extension = target.distanceTo(base)
        const excess = Math.max(0, extension - reach * .9)
        const nextExcess = Math.max(0, target.distanceTo(nextBase) - reach * .87)
        const compression = Math.max(0, minReach - extension)
        const cost = candidate.distanceToSquared(nextPad) + 18 * excess ** 2 + 8 * nextExcess ** 2 + 14 * compression ** 2
        if (cost >= score) continue
        score = cost
        goal.set(trial.x + x * .09, 0, trial.z + z * .09)
      }
    }
  }

  function turnBone(bone, origin, child, destination) {
    oldDirection.subVectors(child, origin).normalize()
    newDirection.subVectors(destination, origin).normalize()
    aim.setFromUnitVectors(oldDirection, newDirection)
    bone.parent.getWorldQuaternion(parent)
    bone.quaternion.premultiply(local.copy(parent).invert().multiply(aim).multiply(parent))
    bone.updateWorldMatrix(false, true)
  }

  return {
    restore() {
      if (!adjusted) return
      bones.forEach((bone, i) => bone.quaternion.copy(original[i]))
      adjusted = false
    },
    reset() {
      planted = false
      swing = 1
    },
    fit(wall, advance, dt, weight, partnerSwinging, release) {
      upper.getWorldPosition(base)
      lower.getWorldPosition(joint)
      end.getWorldPosition(animated)
      if (tip) tip.getWorldPosition(pad).lerp(animated, 1 - tipFraction)
      else pad.copy(animated)
      tipOffset.subVectors(pad, animated)
      const a = base.distanceTo(joint), b = joint.distanceTo(animated)
      if (Math.min(a, b) < .001) return false
      // Preserve the source clip's bend plane and limit extra flexion.
      animatedAxis.subVectors(animated, base)
      const animatedReach = animatedAxis.length()
      animatedAxis.normalize()
      animatedBend.subVectors(joint, base)
      animatedBend.addScaledVector(animatedAxis, -animatedBend.dot(animatedAxis))
      const reach = a + b - Math.min(.012, Math.min(a, b) * .1)
      const sourceAngle = Math.acos(clamp((a * a + b * b - animatedReach ** 2) / (2 * a * b), -1, 1))
      const minReach = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(Math.max(.52, sourceAngle - .36)))
      if (release !== undefined) {
        // Follow the recorded reach across the face. Only close the gap
        // normal to the rock during support, easing off as the limb lifts.
        projectToFace(pad, wall)
        pointOnRock(candidate, trial.x, trial.z)
        weight *= 1 - release
        planted = false
        swing = 1
      } else {
        if (!planted) {
          findHold(wall, reach, minReach, advance)
          hold.copy(goal)
          planted = true
        }
        pointOnRock(candidate, hold.x, hold.z)
        const extension = target.copy(candidate).sub(tipOffset).distanceTo(base)
        if (swing >= 1 && (extension > reach * 1.03 ||
            (!partnerSwinging && (extension > reach * .94 || candidate.distanceToSquared(pad) > .19)))) {
          findHold(wall, reach, minReach, advance)
          if (hold.distanceToSquared(goal) > .075 ** 2) {
            from.copy(hold)
            swing = 0
          }
        }
        let lift = 0
        if (swing < 1) {
          swing = Math.min(1, swing + dt / MathUtils.lerp(.16, .09, smoothstep(advance.length(), .12, .5)))
          hold.lerpVectors(from, goal, smoothstep(swing, 0, 1))
          lift = .085 * Math.sin(Math.PI * swing)
        }
        pointOnRock(candidate, hold.x, hold.z, radius + lift)
      }
      end.getWorldQuaternion(rotation)
      if (tipOffset.lengthSq() > 1e-6) {
        // Brace the palm or sole along the face so the wrist and toe follow
        // the same surface as the contact point.
        tangent.copy(tipOffset).addScaledVector(surfaceNormal, -tipOffset.dot(surfaceNormal))
        if (tangent.lengthSq() > 1e-6) {
          aim.setFromUnitVectors(oldDirection.copy(tipOffset).normalize(), tangent.normalize())
          const correction = Math.min(weight, .28 / Math.max(.001, local.identity().angleTo(aim)))
          rotation.premultiply(local.slerp(aim, correction))
          tipOffset.applyQuaternion(local)
        }
      }
      target.copy(candidate).lerp(pad, 1 - weight)
      const endX = target.x - tipOffset.x, endZ = target.z - tipOffset.z
      const tipX = endX + tipOffset.x / tipFraction, tipZ = endZ + tipOffset.z / tipFraction
      target.y = Math.max(target.y,
        surface(endX, endZ) + tipOffset.y + .03,
        surface(tipX, tipZ) + tipOffset.y * (1 - 1 / tipFraction) + .018)
      target.sub(tipOffset)
      direction.subVectors(target, base)
      const requested = direction.length()
      direction.normalize()
      let distance = clamp(requested, Math.min(minReach, reach), reach)
      if (distance > requested) {
        trial.copy(base).addScaledVector(direction, distance)
        const jointClear = trial.y >= surface(trial.x, trial.z) + .025
        trial.addScaledVector(tipOffset, 1 / tipFraction)
        if (!jointClear || trial.y < surface(trial.x, trial.z) + .015) {
          distance = clamp(requested, Math.abs(a - b) + .008, reach)
        }
      }
      const along = (a * a - b * b + distance * distance) / (2 * distance)
      const fold = Math.sqrt(Math.max(0, a * a - along * along))
      aim.setFromUnitVectors(animatedAxis, direction)
      bend.copy(animatedBend).applyQuaternion(aim).normalize()
      outward.copy(wall).addScaledVector(direction, -wall.dot(direction)).normalize()
      if (bend.lengthSq() < .5) bend.copy(outward)
      knee.copy(base).addScaledVector(direction, along).addScaledVector(bend, fold)
      // Use the smallest outward swivel that clears the rock.
      const clearance = () => knee.y - surface(knee.x, knee.z)
      if (clearance() < .055 && outward.lengthSq() > .5) {
        aim.setFromUnitVectors(bend, outward)
        let best = clearance()
        trial.copy(knee)
        for (let i = 1; i <= 6; i++) {
          local.identity().slerp(aim, i / 6)
          knee.copy(bend).applyQuaternion(local).multiplyScalar(fold)
            .addScaledVector(direction, along).add(base)
          const gap = clearance()
          if (gap > best) {
            best = gap
            trial.copy(knee)
          }
          if (gap >= .055) break
        }
        knee.copy(trial)
      }
      bones.forEach((bone, i) => original[i].copy(bone.quaternion))
      adjusted = true
      turnBone(upper, base, joint, knee)
      lower.getWorldPosition(joint)
      end.getWorldPosition(animated)
      target.copy(base).addScaledVector(direction, distance)
      turnBone(lower, joint, animated, target)
      // Preserve the animated wrist and ankle orientation after moving their joints.
      end.parent.getWorldQuaternion(parent)
      end.quaternion.copy(parent.invert().multiply(rotation))
      end.updateWorldMatrix(false, true)
      return swing < 1
    },
  }
}

// Release and replant frames in the 60-frame uphill take, ordered by
// left hand, left foot, right hand, right foot. Descent retraces the holds.
const reaches = [[0, 19], [26, 53], [37, 54], [1, 21]]

export function climbContact(height, probes, chains) {
  // Close terrain tiles render these same two triangles per height sample.
  const surface = rockSurface(height)
  const limbs = chains.map(chain => fitLimb(chain, surface))
  const checks = probes.filter(({ bone }) => bone).map(probe => ({ ...probe, point: new Vector3() }))
  const normal = new Vector3(), offset = new Vector3()
  const previous = new Vector3(Infinity, 0, 0), position = new Vector3(), advance = new Vector3()
  const swinging = limbs.map(() => false)
  let weight = 0

  function restore() {
    limbs.forEach(limb => limb.restore())
  }

  function adjust(avatar, player, climbing, deck, dt, wallFrame) {
    const { x, y, z, grounded, climb } = player
    position.set(x, y, z)
    const reset = deck || (!grounded && !climb) || previous.distanceToSquared(position) > 9
    if (reset || !dt) advance.set(0, 0, 0)
    else advance.subVectors(position, previous).multiplyScalar(.095 / dt).clampLength(0, .6)
    previous.copy(position)
    if (reset || !climbing) {
      limbs.forEach(limb => limb.reset())
      swinging.fill(false)
      weight = 0
    }
    if (reset) offset.set(0, 0, 0)
    offset.multiplyScalar(Math.exp(-dt * 13))
    if (!deck && climbing) {
      const r = .36
      normal.set(height(x - r, z) - height(x + r, z), 2 * r, height(x, z - r) - height(x, z + r)).normalize()
      avatar.updateMatrixWorld(true)
      for (const probe of checks) probe.point.setFromMatrixPosition(probe.bone.matrixWorld)
      const intersects = distance => {
        const dx = normal.x * distance, dy = normal.y * distance, dz = normal.z * distance
        return checks.some(({ point, radius }) =>
          surface(point.x + dx, point.z + dz) + radius / Math.max(.25, normal.y) > point.y + dy)
      }
      if (intersects(0)) {
        let lo = 0, hi = .85
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) * .5
          if (intersects(mid)) lo = mid
          else hi = mid
        }
        const distance = Math.max(hi, offset.dot(normal))
        offset.copy(normal).multiplyScalar(distance)
      }
      avatar.position.add(offset)
      avatar.updateMatrixWorld(true)
      weight = Math.min(1, weight + dt / .075)
      limbs.forEach((limb, i) => {
        // Chains are ordered hand, foot for each side. Prefer keeping
        // the other hand or foot planted during the reach.
        const opposite = (i + 2) % limbs.length
        let release
        if (wallFrame !== undefined) {
          const [start, end] = reaches[i]
          release = smoothstep(wallFrame, start, start + 5) * (1 - smoothstep(wallFrame, end - 5, end))
        }
        swinging[i] = limb.fit(normal, advance, dt, smoothstep(weight, 0, 1), swinging[opposite], release)
      })
    } else {
      avatar.position.add(offset)
    }
  }
  return { restore, adjust }
}

export function mixamoClimbContact(root, height) {
  const bone = name => root.getObjectByName('mixamorig' + name)
  const probes = [
    { bone: bone('Hips'), radius: .14 },
    { bone: bone('Spine2'), radius: .14 },
    { bone: bone('Head'), radius: .12 },
  ]
  const chains = ['Left', 'Right'].flatMap(side => {
    const joint = name => bone(side + name)
    return [
      { upper: joint('Arm'), lower: joint('ForeArm'), end: joint('Hand'), tip: joint('HandMiddle3'), radius: .04 },
      { upper: joint('UpLeg'), lower: joint('Leg'), end: joint('Foot'), tip: joint('ToeBase'), radius: .065 },
    ]
  })
  return climbContact(height, probes, chains)
}
