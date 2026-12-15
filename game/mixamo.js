import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { wallSpeed, wallSprint } from './physics.js'
import { waterLevel } from './alpine.js'
import { gorgeX, gorgeZ } from './gorge-terrain.js'

const { clamp, damp, lerp } = T.MathUtils

function inPlace(clip) {
  const hip = clip.tracks.find(track => track.name === 'mixamorigHips.position')
  const v = hip.values
  const [x, y, z] = v
  const dx = v.at(-3) - x, dy = v.at(-2) - y, dz = v.at(-1) - z
  for (let i = 0; i < hip.times.length; i++) {
    const t = hip.times[i] / clip.duration
    const j = i * 3
    if (clip.name === 'Climbing Up Wall' || clip.name === 'Climbing Down Wall') {
      // The two FBX takes share a 32 cm hip sway. Their wall planes sit
      // at different depths. Keep the full weight transfer between holds.
      v[j] -= 16
      v[j + 1] += 88 - y - t * dy
      v[j + 2] -= clip.name === 'Climbing Up Wall' ? 31 : 40
      continue
    }
    v[j] = clamp(v[j] - x - t * dx, -12, 12)
    v[j + 2] = clamp(v[j + 2] - z - t * dz, -9, 9)
    let h = v[j + 1]
    switch (clip.name) {
      case 'Climbing To Top':
        h = clamp(h - (y + dy * t) + 90, 62, 100)
        break
      case 'Jumping Down':
      case 'Running Jump':
      case 'Jumping Up':
        h = clamp(h, 81, 98)
        break
      case 'Hard Landing':
        h = Math.min(99, h)
        break
      case 'Swimming':
        h -= 65
        break
      case 'Swimming To Edge':
        h -= 144
        break
      case 'Start Walking':
        v[j + 2] = 0
        break
    }
    v[j + 1] = h
  }
  if (clip.name === 'Start Walking') {
    for (const track of clip.tracks) {
      const size = track.getValueSize()
      const from = track.createInterpolant().evaluate(34 / 30).slice()
      const to = track.createInterpolant().evaluate(76 / 30).slice()
      if (size === 4) {
        const correction = new T.Quaternion().fromArray(to).invert().multiply(new T.Quaternion().fromArray(from))
        for (let i = 0; i < track.times.length; i++) {
          const weight = T.MathUtils.smoothstep(track.times[i], 67 / 30, 76 / 30)
          if (!weight) continue
          new T.Quaternion().fromArray(track.values, i * 4)
            .multiply(new T.Quaternion().slerp(correction, weight)).toArray(track.values, i * 4)
        }
      } else {
        for (let i = 0; i < track.times.length; i++) {
          const weight = T.MathUtils.smoothstep(track.times[i], 67 / 30, 76 / 30)
          for (let j = 0; j < size; j++) track.values[i * size + j] += (from[j] - to[j]) * weight
        }
      }
    }
  }
  return clip
}

export function motionController(root, clips) {
  const mixer = new T.AnimationMixer(root)
  const actions = new Map()
  const glideClips = new Set(['Paragliding', 'Glide Left', 'Glide Right'])
  for (const clip of clips) {
    const action = mixer.clipAction(glideClips.has(clip.name) ? clip : inPlace(clip))
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.paused = true
    actions.set(clip.name, action)
  }
  let active, elapsed = 0, stride = 0, flight = 0, launch = ''
  let wallTime = 0
  let lastSwim = false, lastAir = false, lastY, lastX, lastZ
  let landing = 0, shore = 0, turn = 0, cooldown = 0
  const weights = new Map()
  // Align left-foot support across the three takes. The walk's loop begins
  // at toe-off, while both runs start with the left leg in swing.
  function gaitTime(name) {
    if (name === 'Start Walking') return 34 / 30 + ((stride + .32) % 1) * 1.4
    if (name === 'Running') return (stride % 1) * .7
    if (name === 'Fast Run') return (stride % 1) * (16 / 30)
  }
  function sample(name, time, dt, immediate, bank = 0) {
    const next = actions.get(name)
    const flying = name === 'Paragliding'
    if (active !== next || immediate) {
      if (!weights.has(next)) {
        next.play()
        weights.set(next, 0)
      }
      active = next
      elapsed = 0
      root.userData.motion = name
    }
    elapsed += dt
    const duration = next.getClip().duration
    next.time = clamp(time ?? (elapsed % duration), 0, duration)
    const rate = name === 'Running Jump' || name === 'Jumping Up' || name === 'Running Slide' ? 23 : 15
    const fade = immediate ? 1 : 1 - Math.exp(-rate * dt)
    let sum = 0
    for (const [action, weight] of weights) {
      if (action === next || (flying && glideClips.has(action.getClip().name))) continue
      // Continue the outgoing stride throughout the crossfade.
      const outgoing = action.getClip()
      const phase = gaitTime(outgoing.name)
      if (phase !== undefined) action.time = phase
      if (outgoing.name === 'Idle') action.time = (action.time + dt) % outgoing.duration
      const w = weight * (1 - fade)
      if (w < .001) {
        action.stop()
        weights.delete(action)
      } else {
        action.setEffectiveWeight(w)
        weights.set(action, w)
        sum += w
      }
    }
    if (flying) {
      for (const key of glideClips) {
        const action = actions.get(key)
        if (!weights.has(action)) action.play()
        const amount = key === 'Paragliding' ? 1 - Math.abs(bank) : Math.max(0, key === 'Glide Left' ? -bank : bank)
        const w = (1 - sum) * amount
        action.time = next.time
        action.setEffectiveWeight(w)
        weights.set(action, w)
      }
    } else {
      weights.set(next, 1 - sum)
      next.setEffectiveWeight(1 - sum)
    }
    mixer.update(0)
  }
  return (p, dt, grade, ahead) => {
    const { x, y, z, speed, swim, air, vy, gliding, lift, sliding, low, climb, scramble } = p
    const reset = lastX === undefined || Math.hypot(x - lastX, y - lastY, z - lastZ) > 3
    if (reset) {
      stride = flight = landing = shore = turn = cooldown = 0
      lastAir = lastSwim = false
    }
    const play = (name, time) => sample(name, time, dt, reset)
    if (air && !lastAir) {
      flight = 0
      launch = vy < 1 ? 'Jumping Down' : speed > 2.2 ? 'Running Jump' : 'Jumping Up'
    }
    if (air) flight += dt
    if (lastAir && !air && !swim && p.land > .81) landing = .76
    if (swim && lastSwim && speed > .4 && ahead > -.82 && !shore) shore = .48
    if (!swim || ahead < -1.1 || speed < .2) shore = 0
    if (p.turn > .24 && speed > 3.2 && !cooldown) {
      turn = .45
      cooldown = .75
    }
    if (air || swim || climb || sliding || low) landing = 0
    const wasDescending = !reset && root.userData.motion === 'Climbing Down Wall'
    const descending = grade < -1.12 && (p.surfaceSpeed > .1 || wasDescending) && !low
    if (gliding) sample('Paragliding', undefined, dt, reset, clamp(p.bank ?? 0, -1, 1))
    else if (climb) play('Climbing To Top', .38 + 2.51 * climb.t)
    else if (swim) {
      if (shore) play('Swimming To Edge', .55 + 2.45 * (1 - shore / .48))
      else play('Swimming')
    } else if (air) {
      if (vy < -6 && lift > 1.3) play('Falling')
      else if (launch === 'Running Jump') play(launch, clamp(.37 - vy * .05, 0, .79))
      else if (launch === 'Jumping Up' && vy > -.8) play(launch, .41 + flight * 1.1)
      else play('Jumping Down', 1.26 + clamp(-vy / 8, 0, 1) * .57)
    } else if (sliding) {
      const recover = T.MathUtils.smoothstep(4.3 - speed, 0, 1.68)
      const slide = Math.min(.87, p.slideTime * 1.13)
      play('Running Slide', lerp(slide, 1.48, recover))
    } else if (landing) play('Hard Landing', .61 + (.76 - landing) * 2.24)
    else if (scramble > .5 || descending) {
      const name = descending ? 'Climbing Down Wall' : 'Climbing Up Wall'
      const duration = actions.get(name).getClip().duration
      // Each take starts with both hands on the wall. Walking cadence
      // must not drop the climber into the middle of a reach.
      if (reset || root.userData.wallPhase === undefined) wallTime = 0
      else if (root.userData.motion !== name) wallTime = (1 - root.userData.wallPhase) * duration
      const delta = dt * clamp(p.surfaceSpeed / wallSpeed, 0, wallSprint)
      wallTime = (wallTime + delta) % duration
      stride += delta / duration
      play(name, wallTime)
      root.userData.wallPhase = wallTime / duration
    } else if (low) {
      const sneak = speed < 1.25
      stride += dt * speed / (sneak ? 2.36 : 1.47)
      play(sneak ? 'Sneak Walk' : 'Crouched Walking', (stride % 1) * (sneak ? .9 : 31 / 30))
    } else if (speed < (root.userData.motion === 'Idle' ? .21 : .12)) play('Idle')
    else if (turn && speed > 2.1) play('Running Right Turn', (.45 - turn) * 1.64)
    else {
      const previous = root.userData.motion
      const walk = speed < (previous === 'Start Walking' ? 2.35 : 1.95)
      const fast = speed > (previous === 'Fast Run' ? 5.42 : 5.85)
      const name = walk ? 'Start Walking' : fast ? 'Fast Run' : 'Running'
      stride += dt * speed / (walk ? 1.36 : fast ? 3.02 : 3.32)
      play(name, gaitTime(name))
    }
    if (root.userData.motion !== 'Climbing Up Wall' && root.userData.motion !== 'Climbing Down Wall') {
      root.userData.wallPhase = undefined
    }
    landing = Math.max(0, landing - dt)
    cooldown = Math.max(0, cooldown - dt)
    turn = Math.max(0, turn - dt)
    if (shore) shore = Math.max(.001, shore - dt)
    lastAir = air
    lastSwim = swim
    lastX = x
    lastY = y
    lastZ = z
    return Math.floor(stride * 2)
  }
}

export async function loadMixamo(url, uniforms) {
  const { scene: root, animations } = await new GLTFLoader().loadAsync(url)
  root.name = 'Mixamo'
  root.scale.setScalar(.01)
  root.rotation.y = Math.PI
  const wet = { value: 0 }
  const shelter = { value: 0 }
  root.traverse(mesh => {
    mesh.layers.enable(2)
    if (!mesh.isSkinnedMesh) return
    mesh.frustumCulled = false
    mesh.material.onBeforeCompile = shader => {
      shader.uniforms.wet = wet
      shader.uniforms.shelter = shelter
      shader.uniforms.mirrorPass = uniforms.mirrorPass
      shader.vertexShader = 'varying float elevation;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nelevation = (modelMatrix * vec4(transformed, 1.)).y;',
      )
      shader.fragmentShader = 'varying float elevation;\nuniform float wet, mirrorPass, shelter;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `if (mirrorPass > .5 && elevation < 0.) discard;
        outgoingLight *= 1. - .18 * wet;
        outgoingLight *= mix(vec3(1.),vec3(.23,.32,.43),shelter);
        outgoingLight = mix(vec3(.01,.046,.06) + outgoingLight * vec3(.29,.61,.76),
          outgoingLight, smoothstep(-.17,.03,elevation));
        #include <opaque_fragment>`,
      )
    }
  })
  const play = motionController(root, animations)
  const hands = ['Left', 'Right'].map(side => root.getObjectByName('mixamorig' + side + 'Hand'))
  let water = 0
  function animate(p, dt, grade, ahead) {
    const level = waterLevel(p.x, p.z)
    const step = play(p, dt, grade, ahead - level)
    water = damp(water, p.swim ? 1 : 0, 12, dt)
    root.position.y = p.swim || p.air ? 0 : water * Math.max(0, level - .18 - p.y)
    const down = root.userData.motion === 'Climbing Down Wall'
    const wall = down || root.userData.motion === 'Climbing Up Wall'
    const push = p.grounded && !p.sliding && !p.low ? clamp(p.pull * .004, -.065, .095) : 0
    const target = wall ? Math.PI / 2 - Math.atan(Math.abs(grade)) : push
    root.rotation.x = damp(root.rotation.x, down ? target : -target, 16, dt)
    root.rotation.y = damp(root.rotation.y, down ? 0 : Math.PI, 16, dt)
    const nearFalls = Math.abs(p.x - gorgeX) < 13 && p.y < 5
    const spray = nearFalls && p.z > gorgeZ && p.z < gorgeZ + 16
    shelter.value = nearFalls && p.z > gorgeZ - 22 ? T.MathUtils.smoothstep(gorgeZ - p.z, 0, 5) : 0
    const soaked = p.y < level || spray
    wet.value = damp(wet.value, soaked ? 1 : (p.rain || 0) * (1 - shelter.value), soaked ? 8 : .4, dt)
    return step
  }
  return { root, animate, grip: (i, point) => hands[i].localToWorld(point.set(0, 8, 2.4)) }
}
