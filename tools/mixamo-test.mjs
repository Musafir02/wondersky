import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { motionController } from '../game/mixamo.js'
import { createMotion } from '../game/physics.js'

const bytes = await readFile(new URL('../public/maps/Mixamo.glb', import.meta.url))
const { scene, animations } = await new GLTFLoader().parseAsync(await new Blob([bytes]).arrayBuffer(), '')
assert.equal(animations.length, 21)
assert.ok(!animations.some(clip => ['Run To Dive', 'Flying'].includes(clip.name)))
for (const mesh of ['Beta_Joints', 'Beta_Surface']) assert.ok(scene.getObjectByName(mesh)?.isSkinnedMesh)
const play = motionController(scene, animations)
const hip = scene.getObjectByName('mixamorigHips')
const seen = new Set()
function check(name, body, frames = 1, grade = 0, ahead = 0) {
  const p = { ...createMotion(), ...body }
  for (let i = 0; i < frames; i++) {
    play(p, 1/60, grade, ahead)
    assert.equal(scene.userData.motion, name)
    assert.ok(Math.abs(hip.position.x) < 13 && Math.abs(hip.position.z) < 10)
    assert.ok(hip.position.y > -3 && hip.position.y < 112)
    scene.traverse(node => {
      if (node.isBone) assert.ok(Math.abs(node.quaternion.length() - 1) < .001, node.name)
    })
    seen.add(name)
  }
}
check('Idle', {}, 40)
check('Start Walking', { speed: 1.2 }, 200)
check('Running', { speed: 4.45 }, 50)
const wrist = scene.getObjectByName('mixamorigLeftHand')
const before = wrist.getWorldPosition(wrist.position.clone())
check('Fast Run', { speed: 7.72 }, 49)
assert.ok(before.distanceTo(wrist.getWorldPosition(before.clone())) > 5)
check('Running Right Turn', { speed: 5, turn: .5 }, 15)
check('Running Slide', { sliding: true, slideTime: .47 }, 40)
check('Sneak Walk', { low: true, speed: 1 }, 30)
check('Crouched Walking', { low: true, speed: 1.7 }, 30)
check('Running Jump', { speed: 4, air: true, vy: 5 }, 16)
check('Idle', {})
check('Jumping Up', { air: true, vy: 6 }, 16)
check('Jumping Down', { air: true, vy: -3 }, 14)
check('Falling', { air: true, vy: -9, lift: 4 }, 30)
const flight = { air: true, gliding: true, wing: 1, speed: 10 }
const point = name => scene.getObjectByName('mixamorig' + name).getWorldPosition(hip.position.clone())
check('Paragliding', flight, 50)
assert.ok(point('Head').y - hip.position.y > 48)
for (const side of ['Left', 'Right']) {
  assert.ok(point(side + 'Leg').z - hip.position.z > 30)
  assert.ok(point(side + 'Foot').y < point(side + 'Leg').y - 35)
  assert.ok(point(side + 'Hand').y > point(side + 'Arm').y + 15)
}
for (const [bank, side, outside] of [[-1, 'Left', 'Right'], [1, 'Right', 'Left']]) {
  for (let i = 0; i < 30; i++) {
    check('Paragliding', { ...flight, bank: bank * (i + 1) / 30 })
    const delta = point(outside + 'Hand').y - point(side + 'Hand').y
    if (i === 29) assert.ok(delta > 13, side + ' hand should pull the brake')
  }
  seen.add('Glide ' + side)
  check('Paragliding', flight, 15)
}
check('Hard Landing', { land: .97 }, 31)
check('Climbing To Top', { climb: {t: .46} }, 15)
check('Climbing Up Wall', { scramble: .8, surfaceSpeed: 1.4 }, 40, 1.6)
check('Climbing Down Wall', { speed: 1.4, surfaceSpeed: 2 }, 40, -1.6)
check('Fast Run', { speed: 6 }, 28, 0, -2)
check('Swimming', { swim: true, speed: 3 }, 34, 0, -2)
check('Running Jump', { speed: 6, air: true, vy: 5 }, 12, 0, -2)
check('Swimming', { swim: true, speed: 3 }, 34, 0, -2)
check('Swimming', { swim: true, speed: 2 }, 60, 0, -2)
check('Swimming To Edge', { swim: true, speed: 2 }, 30)
assert.deepEqual(seen, new Set(animations.map(a => a.name)))
console.log('Mixamo mesh, gameplay and paraglider steering passed')
