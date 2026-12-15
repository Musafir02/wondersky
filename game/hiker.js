import { receiveSunlight } from './light.js'
import { loadModel } from './model.js'
import { loadMixamo } from './mixamo.js'
import { waterLevel } from './alpine.js'
import * as T from 'three'
import { clamp } from '../src/core.js'
import { height, uniforms } from '../src/world.js'
import { surfaceAt } from './gorge-terrain.js'
import { aqueductHeight, onAqueduct } from './regions.js'
import { climbContact, mixamoClimbContact } from './climb-contact.js'

const { sin, cos, PI } = Math
const tau = PI * 2
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
// Sample each ankle after animation. A lifted foot leaves a softer, lighter
// contact patch, independently of the full silhouette in the sun depth pass.
function makeShadow(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 31)
  gradient.addColorStop(0, '#0c1019ed')
  gradient.addColorStop(.44, '#10162285')
  gradient.addColorStop(1, '#171e2900')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const shadows = [0, 1].map(() => {
    const mat = new T.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    })
    const patch = new T.Mesh(new T.PlaneGeometry(.5, .68, 4, 6).rotateX(-PI / 2), mat)
    patch.layers.set(1)
    patch.frustumCulled = false
    scene.add(patch)
    return patch
  })
  const ankle = new T.Vector3()
  return (feet, heading, y, lift, swim) => {
    const c = cos(heading), s = sin(heading)
    for (const [index, patch] of shadows.entries()) {
      patch.visible = !swim && lift < .75
      if (!patch.visible) continue
      feet[index].getWorldPosition(ankle)
      const x = ankle.x + .055 * s, z = ankle.z - .055 * c
      const floor = surfaceAt(x, z, y, height(x, z))
      const gap = Math.max(0, ankle.y - floor - .11, lift)
      patch.visible = gap < .65 && Math.abs(floor - y + lift) < .65
      if (!patch.visible) continue
      const spread = 1 + gap
      patch.material.opacity = .64 * (1 - T.MathUtils.smoothstep(gap, 0, .65)) / (spread * spread)
      patch.position.set(x, 0, z)
      patch.rotation.y = -heading
      patch.scale.set(spread, 1, spread)
      const pos = patch.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) * spread, v = pos.getZ(i) * spread
        const a = x + c * u - s * v, b = z + s * u + c * v
        const ground = surfaceAt(a, b, y, height(a, b))
        pos.setY(i, Math.abs(ground - floor) < .38 ? ground + .018 : floor - .08)
      }
      pos.needsUpdate = true
    }
  }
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

export async function makeHiker(scene, url) {
  const avatar = group(scene)
  const pelvis = group(avatar)
  const body = group(pelvis)
  const head = group(body)
  const limbs = [-1, 1].map((side) => {
    const arm = group(body)
    const thigh = group(pelvis)
    const shin = group(thigh)
    return { side, arm, elbow: group(arm), thigh, shin, boot: group(shin) }
  })
  const rig = { pelvis, body, head, limbs }
  const mixamo = await loadMixamo(url, uniforms)
  receiveSunlight(mixamo.root)
  avatar.add(mixamo.root)
  const rockContact = mixamoClimbContact(mixamo.root, height)
  const feet = ['Left', 'Right'].map(side => mixamo.root.getObjectByName('mixamorig' + side + 'Foot'))
  const shadow = makeShadow(scene)
  const swap = document.getElementById('outfit')
  let custom = null, customContact = null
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
      const model = await loadModel(file, rig)
      receiveSunlight(model.root)
      custom?.dispose()
      custom = model
      customContact = climbContact(height, model.contacts.probes, model.contacts.chains)
      avatar.add(custom.root)
      mixamo.root.visible = false
      swap.hidden = false
      message.hidden = true
      document.getElementById('resume').click()
    } catch (error) {
      message.textContent = 'Could not load this character. ' + error.message
    } finally {
      picker.value = ''
      openModel.disabled = false
    }
  }
  swap.onclick = () => {
    custom?.dispose()
    custom = customContact = null
    mixamo.root.visible = true
    swap.hidden = true
    message.hidden = true
    document.getElementById('resume').click()
  }
  let phase = 0,
    sprint = 0,
    pace = 0,
    water = 0,
    lean = 0,
    customClimb = 0,
    wallTurn = 0
  function pose(player, time, dt) {
    const deck = onAqueduct(player)
    if (custom) {
      customContact.restore()
      const step = customPose(player, time, dt, deck)
      const climbing = player.climb || (player.grounded && customClimb > .12)
      customContact.adjust(avatar, player, Boolean(climbing), deck, dt)
      shadow(custom.feet, player.heading, player.y, player.lift, player.swim)
      return step
    }
    const { x, y, z, heading, lift, swim, wing, bank } = player
    const at = d => {
      const a = x + d * sin(heading), b = z - d * cos(heading)
      return surfaceAt(a, b, y, height(a, b), player)
    }
    const along = .65 * sin(heading)
    const grade = deck
      ? (aqueductHeight(x + along) - aqueductHeight(x - along)) / 1.3
      : (at(.65) - at(-.65)) / 1.3
    avatar.position.set(x, y, z)
    avatar.rotation.set(0, -heading, -.29 * bank * wing)
    rockContact.restore()
    const step = mixamo.animate(player, dt, grade, at(Math.max(1.25, player.speed * .45)))
    const wall = mixamo.root.userData.motion === 'Climbing Up Wall' ||
      mixamo.root.userData.motion === 'Climbing Down Wall'
    rockContact.adjust(avatar, player, Boolean(player.climb || (player.grounded && wall)), deck, dt)
    shadow(feet, heading, y, lift, swim)
    return step
  }
  function customPose(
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
      grounded,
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
    deck,
  ) {
    const fx = sin(heading),
      fz = -cos(heading)
    const grade = (height(x + fx * 0.7, z + fz * 0.7) - height(x - fx * 0.7, z - fz * 0.7)) / 1.4
    lean = T.MathUtils.damp(lean, clamp(Math.atan(grade) * clamp(speed / 2, 0, 1), -0.5, 0.5), 8, dt)
    // As the swimmer stands up in the shallows, ease the hips back
    // down to the riverbed at the same rate as the stroke fades out.
    avatar.position.set(x, swim || lift > 0 ? y : y + water * Math.max(0, waterLevel(x, z) - .18 - y), z)
    const down = !deck && grounded && grade < -1.12 && speed > .3 && d < .1 && s < .1
    customClimb = T.MathUtils.damp(customClimb, deck ? 0 : down ? 1 : scramble, 16, dt)
    wallTurn = T.MathUtils.damp(wallTurn, down ? PI : 0, 18, dt)
    avatar.rotation.y = -heading + wallTurn
    avatar.rotation.z = -0.29 * bank * wing
    pace = T.MathUtils.damp(pace, Math.min(1, speed / 0.98), 13, dt)
    water = T.MathUtils.damp(water, swim ? 1 : 0, 9, dt)
    const run = clamp((speed - 2.1) / 3, 0, 1)
    sprint = T.MathUtils.damp(sprint, b * T.MathUtils.smoothstep(speed, 3.5, 6.5), 12, dt)
    const stride = 1.43 + run * 1.27 + sprint * 1.17
    const cadence = swim
      ? 0.54 + speed * 0.13
      : (speed / stride) * (1 - s) * (1 - 0.89 * clamp(lift * 4, 0, 1))
    phase += dt * tau * T.MathUtils.lerp(cadence, Math.min(2.5, surfaceSpeed / climbStride), scramble)
    const planted = Math.min(0.47, (0.51 + 0.18 * run) / stride)
    const swing = sin(phase) * pace * (1 - s)
    const drive = (1 - water) * (1 - wing) * (1 - s) * (1 - scramble)
    const effort = drive * pace * (0.48 * run + 0.52 * sprint)
    const twist = sin(phase - .22) * effort * (1 - clamp(lift * 3, 0, 1))
    const breathing = sin(time * 2.5) * 0.005
    const jump = clamp(lift * 3, 0, 1)
    // Lower the pelvis before solving the knees, so crouching or absorbing
    // a landing doesn't push the feet through the ground.
    const { upper, lower, sole, standing } = custom
    const hip =
      standing + breathing - (0.024 + 0.036 * run) * cos(phase * 2) * pace * (1 - s) - 0.28 * d - 0.12 * k
    pelvis.position.y = T.MathUtils.lerp(hip, 0.078 + 0.024 * sin(3 * time), water)
    pelvis.rotation.x = -water * 1.18
    pelvis.rotation.y = -0.085 * twist
    body.rotation.set(
      -0.063 - 0.14 * run - 0.09 * effort + breathing,
      0.085 * swing + 0.175 * twist,
      0.018 * swing + 0.033 * twist + 0.018 * (1 - pace),
    )
    head.rotation.x = 0.075 + 0.076 * run + 0.093 * effort
    head.rotation.y = 0.087 * sin(time * 0.83) - 0.08 * swing - 0.09 * twist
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
      const spread = 0
      thigh.rotation.z = side * spread
      boot.rotation.z = -side * spread
      const footX = side * (0.09 + spread * (upper + lower))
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
      const drop = hip - sole - stepLift - ground
      const reach = clamp(Math.hypot(drop / cos(spread), footZ), Math.abs(upper - lower) + 0.01, upper + lower)
      const knee = Math.acos(clamp((reach * reach - upper * upper - lower * lower) / (2 * upper * lower), -1, 1))
      const bend = Math.atan2(lower * sin(knee), upper + lower * cos(knee))
      thigh.rotation.x = T.MathUtils.lerp(Math.atan2(-footZ, drop) + bend, 0.15 * sin(2 * a), water)
      shin.rotation.x = T.MathUtils.lerp(-knee, -0.36 + 0.25 * sin(2 * a), water)
      const ankle = pitch * (1 - arc) - arc * (0.16 + 0.52 * run) * pace * (0.55 + cos(PI * u))
      boot.rotation.x = (ankle - thigh.rotation.x - shin.rotation.x) * (1 - water) - 0.65 * water
      const kick = T.MathUtils.smoothstep(u, 0, .155) * (1 - T.MathUtils.smoothstep(u, .68, 1)) * effort
      const recover = T.MathUtils.smoothstep(u, .095, .54)
      const extend = T.MathUtils.smoothstep(u, .54, 1)
      const hipSwing = -0.74 + 1.99 * recover - 0.74 * extend
      const fold = T.MathUtils.smoothstep(u, .01, .28) * (1 - T.MathUtils.smoothstep(u, .34, .88))
      const curl = -0.26 - 1.88 * fold
      thigh.rotation.x = T.MathUtils.lerp(thigh.rotation.x, hipSwing, kick)
      shin.rotation.x = T.MathUtils.lerp(shin.rotation.x, curl, kick)
      boot.rotation.x = T.MathUtils.lerp(boot.rotation.x, 0.32 + 0.14 * recover, kick)
      const stroke = sin(a - .22)
      const back = .5 + .5 * stroke
      const spreadArm = .125 + .015 * sin(time * 2)
      const reachArm = .98 + .92 * cos(a)
      const swingArm = -.19 - .5 * sin(a) * pace + side * (1 - pace) * .048
      const pump = -.24 - .97 * stroke
      const liftArm = T.MathUtils.lerp(spreadArm, .27 + .27 * back, effort)
      arm.rotation.z = side * T.MathUtils.lerp(liftArm, .16 + reachArm, water)
      arm.rotation.x = T.MathUtils.lerp(T.MathUtils.lerp(swingArm, pump, effort), 1.2 + 1.62 * sin(a), water)
      const relaxed = .28 + .41 * pace
      const flex = 1.24 - .19 * stroke + .09 * cos(a)
      elbow.rotation.x = T.MathUtils.lerp(T.MathUtils.lerp(relaxed, flex, effort), .84, water)
      elbow.rotation.z = -side * (.04 + .13 * effort) * (1 - water)
    }

    pelvis.position.y -= 0.516 * s
    body.rotation.z -= turn * (0.32 + 0.19 * effort)
    body.rotation.x += 0.47 * s - 0.24 * d - 0.15 * h - 0.14 * k - 0.085 * b
    head.rotation.x -= 0.32 * s - 0.12 * d - 0.06 * b
    const tilt = (clamp(pull / 42, -0.2, 0.3) + lean * 0.55) * (1 - s)
    body.rotation.x -= tilt
    head.rotation.x += tilt * 0.6
    body.rotation.x = T.MathUtils.lerp(body.rotation.x, 0.015 * sin(phase * 2), water)
    head.rotation.x = T.MathUtils.lerp(head.rotation.x, 1.24, water)
    head.rotation.z = -body.rotation.z * 0.58
    const descent = T.MathUtils.smoothstep(-vy, -6, 5)
    const tuck = sin(PI * descent)
    const flight = jump * (1 - h) * (1 - water)
    body.rotation.x += flight * (.14 - .15 * descent)
    body.rotation.y += flight * (.22 - .42 * descent)
    head.rotation.y -= flight * (.12 - .26 * descent)
    for (const { side, arm, elbow, thigh, shin, boot } of limbs) {
      const blend = (v, t, w) => v + (t - v) * w
      const bend = side > 0
      elbow.rotation.z *= (1 - flight) * (1 - wing) * (1 - scramble) * (1 - h)
      thigh.rotation.x = blend(thigh.rotation.x, bend ? 1.44 - .62 * descent : -.22 + .69 * descent, flight)
      shin.rotation.x = blend(shin.rotation.x, bend ? -1.26 - .31 * tuck : -.73 - .71 * tuck, flight)
      arm.rotation.z = blend(arm.rotation.z, side * (.39 + .69 * descent), flight)
      arm.rotation.x = blend(arm.rotation.x, bend ? -1.03 + .58 * descent : 1.33 - 1.52 * descent, flight)
      elbow.rotation.x = blend(elbow.rotation.x, bend ? .65 - .38 * descent : 1.23 - .68 * descent, flight)
      boot.rotation.x = blend(boot.rotation.x, bend ? -0.18 : 0.45, flight)
      const brace = clamp(-vy / 9, 0, 1) * flight * 0.7
      arm.rotation.x = blend(arm.rotation.x, -0.14 - side * .55, brace)
      elbow.rotation.x = blend(elbow.rotation.x, 0.32, brace)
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
    if (customClimb > .001 && !deck && grounded) {
      const angle = Math.atan(Math.max(.8, Math.abs(grade)))
      scramblePose(avatar, pelvis, body, head, limbs, angle, phase, customClimb)
    }
    if (wing > 0) {
      pelvis.rotation.y *= 1 - wing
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
    custom.pose()
    return Math.floor(phase / PI + planted)
  }
  return { avatar, pose, grip: (index, point) => (custom || mixamo).grip(index, point) }
}
