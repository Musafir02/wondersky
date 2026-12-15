import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import assert from 'node:assert/strict'
import { loadModel } from '../game/model.js'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}
const group = (parent, name, x = 0, y = 0, z = 0) => {
  const joint = new T.Group()
  joint.name = name
  joint.position.set(x, y, z)
  parent.add(joint)
  return joint
}
const root = new T.Group()
const hips = group(root, 'Hips', 0, 0.9)
function cover(parent, length) {
  const obj = new T.Mesh(new T.BoxGeometry(0.12, length, 0.12), new T.MeshStandardMaterial())
  obj.position.y = -length / 2
  parent.add(obj)
}
const spine = group(hips, 'Spine', 0, 0.42)
cover(spine, 0.42)
cover(group(spine, 'Head', 0, 0.43), 0.36)
const source = { pelvis: new T.Group(), limbs: [] }
source.body = group(source.pelvis, 'torso')
source.head = group(source.body, 'head')
source.pelvis.position.y = 0.896
for (const [i, side] of ['Right', 'Left'].entries()) {
  const thigh = group(hips, side + 'UpLeg', i ? 0.1 : -0.1)
  const shin = group(thigh, side + 'Leg', 0, -0.42)
  const foot = group(shin, side + 'Foot', 0, -0.42)
  const arm = group(spine, side + 'Arm', i ? 0.3 : -0.3)
  const elbow = group(arm, side + 'ForeArm', 0, -0.31)
  const hand = group(elbow, side + 'Hand', 0, -0.32)
  cover(thigh, 0.42)
  cover(shin, 0.42)
  cover(foot, 0.06)
  cover(arm, 0.31)
  cover(elbow, 0.32)
  cover(hand, 0.06)
  const a = group(source.body, 'upper'),
    t = group(source.pelvis, 'thigh')
  const lower = group(t, 'shin')
  source.limbs.push({
    arm: a,
    elbow: group(a, 'elbow'),
    thigh: t,
    shin: lower,
    boot: group(lower, 'foot'),
  })
}
const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
const model = await loadModel(new Blob([bytes]), source)
model.pose()
const foot = model.root.getObjectByName('RightFoot')
const start = foot.getWorldPosition(new T.Vector3())
source.limbs[0].thigh.rotation.x = 0.9
model.pose()
const end = foot.getWorldPosition(new T.Vector3())
assert.ok(start.x < 0 && end.z < -0.5 && end.y > start.y)
model.dispose()
console.log('GLB import and knee chain passed')
