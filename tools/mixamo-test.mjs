import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Group } from 'three'
import { mixamoClimbContact } from '../game/climb-contact.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { motionController } from '../game/mixamo.js'
import { createMotion, wallSpeed } from '../game/physics.js'

const bytes = await readFile(new URL('../public/maps/Mixamo.glb', import.meta.url))
const { scene, animations } = await new GLTFLoader().parseAsync(await new Blob([bytes]).arrayBuffer(), '')
assert.equal(animations.length, 21)
assert.ok(!animations.some(clip => ['Run To Dive', 'Flying'].includes(clip.name)))
for (const mesh of ['Beta_Joints', 'Beta_Surface']) assert.ok(scene.getObjectByName(mesh)?.isSkinnedMesh)
// Check the shipped asset before the controller removes root travel.
for (const name of ['Climbing Up Wall', 'Climbing Down Wall']) {
  const source = await readFile(new URL('./animations/' + name + '.fbx', import.meta.url))
  const clip = new FBXLoader().parse(await new Blob([source]).arrayBuffer(), '').animations[0].optimize()
  const hips = clip.tracks.find(track => track.name === 'mixamorigHips.position').values
  const speed = (hips.at(-2) - hips[1]) / (100 * clip.duration)
  const direction = name === 'Climbing Up Wall' ? 1 : -1
  assert.ok(Math.abs(speed - direction * wallSpeed) < 1e-5)
  const packed = animations.find(animation => animation.name === name)
  assert.equal(packed.tracks.length, clip.tracks.length)
  for (const track of clip.tracks) {
    const output = packed.tracks.find(t => t.name === track.name)
    assert.deepEqual(output.times, track.times, name + ' timing ' + track.name)
    assert.deepEqual(output.values, track.values, name + ' pose ' + track.name)
  }
}
const play = motionController(scene, animations)
const hip = scene.getObjectByName('mixamorigHips')
const seen = new Set()
function check(name, body, frames = 1, grade = 0, ahead = 0) {
  const p = { ...createMotion(), ...body }
  const leavingWall = scene.userData.motion?.endsWith(' Wall')
  for (let i = 0; i < frames; i++) {
    play(p, 1/60, grade, ahead)
    assert.equal(scene.userData.motion, name)
    if (name.endsWith(' Wall') || (leavingWall && i < 12)) {
      assert.ok(Math.abs(hip.position.x) < 18 && Math.abs(hip.position.z) < 58)
      assert.ok(hip.position.y > 52 && hip.position.y < 125)
    } else {
      assert.ok(Math.abs(hip.position.x) < 13 && Math.abs(hip.position.z) < 10)
      assert.ok(hip.position.y > -3 && hip.position.y < 112)
    }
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
check('Climbing Up Wall', { scramble: .8, surfaceSpeed: wallSpeed }, 30, 1.6)
assert.ok(Math.abs(scene.userData.wallPhase - .25) < 1e-5)
check('Climbing Down Wall', { speed: .34, surfaceSpeed: wallSpeed }, 12, -1.6)
assert.ok(Math.abs(scene.userData.wallPhase - .85) < 1e-5)
check('Climbing Down Wall', { surfaceSpeed: 0 }, 30, -1.6)
assert.ok(Math.abs(scene.userData.wallPhase - .85) < 1e-5)
check('Fast Run', { speed: 6 }, 28, 0, -2)
check('Swimming', { swim: true, speed: 3 }, 34, 0, -2)
check('Running Jump', { speed: 6, air: true, vy: 5 }, 12, 0, -2)
check('Swimming', { swim: true, speed: 3 }, 34, 0, -2)
check('Swimming', { swim: true, speed: 2 }, 60, 0, -2)
check('Swimming To Edge', { swim: true, speed: 2 }, 30)
assert.deepEqual(seen, new Set(animations.map(a => a.name)))
console.log('Mixamo mesh, gameplay and paraglider steering passed')

// Test the actual packed rig. Restore before each sample, including frames
// where the mixer leaves an unchanged track untouched.
const avatar = new Group()
avatar.add(scene)
scene.rotation.y = Math.PI
scene.scale.setScalar(.01)
const contact = mixamoClimbContact(scene, () => -1)
const body = { ...createMotion(), x: 10 }
function pose(floor) {
  contact.restore()
  avatar.position.set(body.x, 0, 0)
  play(body, 1 / 60, 0, 0)
  contact.adjust(avatar, body, Boolean(body.climb), false, 1 / 60, undefined, floor)
}
for (const slope of [-.54, 0, .38]) {
  const floor = (x, z) => slope * (x - body.x) - .18 * z
  for (let i = 0; i < 60; i++) pose(floor)
  for (const side of ['Left', 'Right']) {
    const toe = point(side + 'ToeBase'), ankle = point(side + 'Foot')
    assert.ok(Math.abs(toe.y - floor(toe.x, toe.z)) < .015)
    assert.ok(Math.abs(ankle.y - .088 - floor(ankle.x, ankle.z)) < .04)
  }
}
body.grounded = false
body.climb = { x: body.x, z: 0, lip: .48, top: 1.46, nx: 0, nz: -1, t: 0, hanging: true }
for (let i = 0; i < 60; i++) pose(() => 0)
for (const side of ['Left', 'Right']) {
  const hand = point(side + 'Hand')
  for (const joint of ['Leg', 'Foot', 'ToeBase']) {
    const gap = point(side + joint).z + body.climb.lip
    assert.ok(gap > 0 && (joint !== 'ToeBase' || gap < .05), side + joint + ' wall gap ' + gap)
  }
  assert.ok(Math.abs(hand.y - body.climb.top - .035) < .015)
  assert.ok(Math.abs(hand.z + body.climb.lip) < .015)
}
console.log('Foot placement and ledge grip passed')
