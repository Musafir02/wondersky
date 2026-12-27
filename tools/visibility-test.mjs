import { gridIndices, distanceLevel } from '../src/grid-lod.js'
import { waterGrid } from '../src/water-grid.js'
import { landscape } from '../game/terrain.js'
import { reflectionCache } from '../game/pass-cache.js'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cameraView, deferMesh, instanceCulling, plantCell, streamMeshes } from '../src/visibility.js'
import { geometryFor, patchData, ridgeOcclusion, selectBlocks } from '../game/terrain.js'

const scene = new T.Scene()
const camera = new T.PerspectiveCamera(60, 1, .1, 200)
const reflected = camera.clone()
reflected.rotation.y = Math.PI
const light = new T.OrthographicCamera(-6, 6, 6, -6, .1, 200)
light.position.z = 20
light.layers.set(4)
const register = instanceCulling(scene)
const draw = view => {
  view.updateMatrixWorld()
  scene.onBeforeRender(null, scene, view, null)
}
const changes = cameraView()
camera.updateMatrixWorld()
assert.ok(changes(camera))
assert.equal(changes(camera), null)
camera.aspect = .65
camera.updateProjectionMatrix()
assert.ok(changes(camera))
const group = new T.Group()
group.position.x = 5
const rocks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3)
group.add(rocks)
scene.add(group)
for (const [i, z] of [-8, 8, -12].entries()) {
  rocks.setMatrixAt(i, new T.Matrix4().makeTranslation(-5, 0, z))
  rocks.setColorAt(i, new T.Color(i + 1, 0, 0))
}
const capture = register(rocks)
const ids = () => Array.from({ length: rocks.count }, (_, i) => rocks.instanceColor.getX(i))
draw(camera)
assert.deepEqual(ids(), [1, 3])
const version = rocks.instanceMatrix.version
draw(camera)
assert.equal(rocks.instanceMatrix.version, version)
draw(reflected)
assert.deepEqual(ids(), [2])
draw(camera)
assert.deepEqual(ids(), [1, 3])
camera.rotation.y = Math.PI / 2
draw(camera)
assert.equal(rocks.count, 0)
camera.rotation.y = 0
draw(camera)
assert.deepEqual(ids(), [1, 3])
rocks.count = 1
rocks.setMatrixAt(0, new T.Matrix4().makeTranslation(10, 0, -8))
capture()
draw(camera)
assert.equal(rocks.count, 0)

const geo = new T.InstancedBufferGeometry()
const roots = new T.InstancedBufferAttribute(new Float32Array([0,-8,3,0, 0,8,4,0, 25,9,3,0]), 4)
geo.setAttribute('root', roots)
geo.instanceCount = 3
const trees = new T.Mesh(geo)
trees.layers.set(4)
scene.add(trees)
register(trees, { branches: true })
draw(camera)
assert.equal(geo.instanceCount, 3)
draw(light)
assert.equal(geo.instanceCount, 2)
light.position.x = 25
draw(light)
assert.equal(geo.instanceCount, 1)
assert.equal(roots.getX(0), 25)
light.position.x = 0
draw(light)
assert.equal(geo.instanceCount, 2)
assert.equal(roots.getX(0), 0)
assert.ok(plantCell([3, 1, 4, 10], 4, 2).box.containsPoint(new T.Vector3(5, 3, 6)))

const ridge = ridgeOcclusion((x, z) => Math.abs(z) === 16 && Math.abs(x) < 10 ? 6 : 0)
camera.position.y = 2
const hidden = ridge(camera, camera.position)
const target = (x, y, z) => new T.Box3().setFromCenterAndSize(new T.Vector3(x, y, z), new T.Vector3(1, 1, 1))
assert.ok(hidden(target(0, 1, -48)))
assert.ok(hidden(target(0, 1, 48)))
assert.ok(!hidden(target(0, 1, -12)))
assert.ok(!hidden(target(0, 18, -48)))
assert.ok(!hidden(target(29, 1, -48)))
const notch = ridgeOcclusion((x, z) => z === -16 && x !== 0 ? 6 : 0)
assert.equal(notch(camera, camera.position)(target(0, 1, -48)), false)
const cave = ridgeOcclusion((x, z) => z === -168 ? 6 : 0)
camera.position.set(-160, 2, -152)
assert.equal(cave(camera, camera.position)(target(-160, 1, -198)), false)
camera.position.y = 0
assert.equal(ridge(camera, camera.position), null)
for (const step of [1, 2, 4, 8, 16]) {
  const tile = patchData(-256, -256, step, (x, z) => Math.sin(x * .2) * Math.cos(z) * 5)
  const geometry = geometryFor(-256, -256, tile)
  const { strips } = geometry.userData
  const vertex = new T.Vector3()
  for (const block of strips) {
    for (let i = block.start; i < block.end; i++) {
      vertex.fromArray(tile.positions, tile.indices[i] * 3)
      assert.ok(block.box.containsPoint(vertex))
    }
  }
  if (step > 2) continue
  const view = { intersectsBox: box => box.min.x > -200 }
  selectBlocks(geometry, view, -Infinity)
  const partial = geometry.drawRange.count
  assert.ok(partial > 0 && partial < tile.indices.length)
  const version = geometry.index.version
  selectBlocks(geometry, view, -Infinity)
  assert.equal(version, geometry.index.version)
  selectBlocks(geometry, view, 6)
  assert.equal(geometry.drawRange.count, 0)
  selectBlocks(geometry, { intersectsBox: () => true }, -Infinity)
  assert.equal(geometry.drawRange.count, tile.indices.length)
  assert.deepEqual(geometry.index.array, tile.indices)
}

const sky = {
  lightTint: { value: new T.Vector3() }, sun: { value: new T.Vector3() },
  skyState: { value: new T.Vector4() },
}
let renders = 0
const refresh = reflectionCache(() => renders++, camera, sky)
assert.equal(refresh(1, false), true)
assert.equal(refresh(2, false), false)
camera.rotation.y += .5
assert.equal(refresh(3, false), true)
camera.aspect = 1
camera.updateProjectionMatrix()
assert.equal(refresh(4, false), true)
sky.skyState.value.w = .5
assert.equal(refresh(5, false), true)
assert.equal(refresh(6, true), true)
assert.equal(refresh(7, false, true), true)
assert.equal(renders, 6)
console.log('Visibility, per-camera buffers, terrain blocks, reflections and ridge checks passed')

// A spatial cell must not leak the main camera's selection into a mirror or
// into a second capture of moved instances.
camera.position.set(0, 0, 0)
camera.rotation.set(0, 0, 0)
const forest = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 96)
for (let i = 0; i < forest.count; i++) {
  forest.setMatrixAt(i, new T.Matrix4().makeTranslation(i % 3 === 2 ? 100 : 0, 0, i % 3 === 1 ? 10 : -10))
  forest.setColorAt(i, new T.Color(i, 0, 0))
}
scene.add(forest)
const updateForest = register(forest)
draw(camera)
assert.equal(forest.count, 32)
for (let i = 0; i < 32; i++) assert.equal(forest.instanceColor.getX(i), i * 3)
draw(reflected)
assert.equal(forest.count, 32)
for (let i = 0; i < 32; i++) assert.equal(forest.instanceColor.getX(i), i * 3 + 1)
forest.count = 1
forest.setMatrixAt(0, new T.Matrix4().makeTranslation(0, 0, -4))
updateForest()
draw(camera)
assert.equal(forest.count, 1)

// Two static building ranges in opposite directions. Confirm that both
// can be restored after a shadow pass, including index order.
const facade = new T.BufferGeometry()
facade.setAttribute('position', new T.Float32BufferAttribute([
  -1,0,-6, 1,0,-6, 0,1,-6, -1,0,6, 1,0,6, 0,1,6,
], 3))
const front = Array.from({ length: 96 }, (_, i) => i % 3)
const back = front.map(i => i + 3)
facade.setIndex([...front, ...back])
const house = new T.Mesh(facade)
house.userData.staticBuilding = true
house.layers.enable(4)
scene.add(house)
register.buildings()
const faces = () => Array.from(facade.index.array.subarray(0, facade.drawRange.count))
draw(camera)
assert.deepEqual(faces(), front)
draw(reflected)
assert.deepEqual(faces(), back)
draw(light)
assert.deepEqual(faces(), [...front, ...back])
draw(camera)
assert.deepEqual(faces(), front)
selectBlocks(facade, { intersectsBox: () => true }, -Infinity, box => box.max.z < 0)
assert.deepEqual(faces(), back)
console.log('Spatial cells and static building visibility passed')

// A camera turn without movement must build previously unseen tiles.
const terrainScene = new T.Scene()
const ground = landscape(terrainScene, new T.MeshBasicMaterial(), () => 5)
const lens = new T.PerspectiveCamera(60, 1, .1, 180)
lens.position.set(64, 8, 64)
const view = new T.Frustum()
function turn(angle) {
  lens.rotation.y = angle
  lens.updateMatrixWorld()
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse))
  ground(lens.position, null, { camera: lens, view })
}
turn(0)
assert.ok(terrainScene.children.length > 0)
assert.ok(terrainScene.children.every(m => view.intersectsBox(m.geometry.boundingBox)))
assert.ok(terrainScene.children.every(m => m.geometry.boundingBox.min.z < 128))
turn(Math.PI)
assert.ok(terrainScene.children.some(m => m.geometry.boundingBox.max.z > 129))
const built = terrainScene.children.length
turn(0)
assert.equal(terrainScene.children.length, built)

const grid = new T.PlaneGeometry(16, 16, 16, 16).rotateX(-Math.PI / 2)
const selectWater = waterGrid(grid, 16, 10)
const eye = new T.Vector3()
const half = { intersectsBox: box => box.max.z < 1 }
assert.equal(selectWater(half, eye), true)
assert.equal(grid.drawRange.count, 2 * 8 * 8 * 6)
const nearWater = grid.index.array.slice(0, grid.drawRange.count)
assert.equal(selectWater(half, eye.set(0, 50, 0)), true)
assert.equal(grid.drawRange.count, 2 * 32 * 3)
assert.equal(selectWater({ intersectsBox: () => false }, eye), false)
assert.equal(grid.drawRange.count, 0)
selectWater(half, eye.set(0, 0, 0))
assert.deepEqual(grid.index.array.slice(0, grid.drawRange.count), nearWater)
console.log('Camera-only terrain generation and water LOD passed')

let builds = 0
const behind = new T.Box3(new T.Vector3(63, 4, 90), new T.Vector3(65, 9, 92))
deferMesh(terrainScene, behind, () => builds++)
assert.equal(streamMeshes(terrainScene, view), false)
assert.equal(builds, 0)
turn(Math.PI)
assert.equal(streamMeshes(terrainScene, view), true)
assert.equal(streamMeshes(terrainScene, view), false)
assert.equal(builds, 1)
console.log('Deferred static batches build once on entering the view')

// All levels must cover the same area with identical boundary samples.
for (const step of [1, 2, 4, 8]) {
  const ids = gridIndices(16, step, (x, z) => x + 17 * z)
  const vertices = new Set(ids)
  for (let i = 0; i <= 16; i++) {
    for (const edge of [i, i + 16 * 17, i * 17, i * 17 + 16]) assert.ok(vertices.has(edge))
  }
  let area = 0
  for (let i = 0; i < ids.length; i += 3) {
    const [a, b, c] = ids.subarray(i, i + 3)
    const x = v => v % 17, z = v => Math.floor(v / 17)
    const twice = (z(b) - z(a)) * (x(c) - x(a)) - (x(b) - x(a)) * (z(c) - z(a))
    assert.ok(twice > 0)
    area += twice / 2
  }
  assert.equal(area, 256)
}
assert.equal(distanceLevel(101, [100, 200]), 1)
assert.equal(distanceLevel(98, [100, 200], 1), 1)
assert.equal(distanceLevel(89, [100, 200], 1), 0)
assert.equal(distanceLevel(300, [100, 200], 0), 2)
assert.equal(distanceLevel(0, [100, 200], 2), 0)

const flat = geometryFor(0, 0, patchData(0, 0, 1, () => 5))
const oneBlock = { intersectsBox: box => box.min.x < 0 && box.min.z < 0 }
const triangles = distance => {
  lens.position.set(8, 5 + distance, 8)
  selectBlocks(flat, oneBlock, -Infinity, null, lens)
  return flat.drawRange.count / 3
}
const counts = [0, 60, 150].map(triangles)
assert.ok(counts[0] > counts[1] && counts[1] > counts[2])
assert.equal(triangles(0), counts[0])
assert.deepEqual(flat.index.array.slice(0, counts[0] * 3), flat.userData.source.slice(0, counts[0] * 3))
const waterCounts = [0, 7, 15].map(y => {
  selectWater(half, eye.set(0, y, 0))
  return grid.drawRange.count / 6
})
assert.ok(waterCounts[0] > waterCounts[1] && waterCounts[1] > waterCounts[2])
console.log('Triangles per terrain block', counts, 'per water patch', waterCounts)

// A distant leaf cluster keeps its central tuft. Camera movement must
// restore the original transforms and colors of the finer layers.
const orchardScene = new T.Scene()
const leaves = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 5)
for (let i = 0; i < leaves.count; i++) {
  leaves.setMatrixAt(i, new T.Matrix4().makeTranslation(i * .1, 0, -5))
  leaves.setColorAt(i, new T.Color(i * .2, 0, 0))
}
orchardScene.add(leaves)
instanceCulling(orchardScene)(leaves, { rangeByInstance: i => i === 0 ? Infinity : i * 20 })
const leafEye = new T.PerspectiveCamera(60, 1, .1, 500)
for (const [z, expected] of [[0, 5], [45, 3], [100, 1], [0, 5]]) {
  leafEye.position.z = z
  leafEye.updateMatrixWorld()
  orchardScene.onBeforeRender(null, orchardScene, leafEye, null)
  assert.equal(leaves.count, expected)
  if (expected === 3) assert.ok(Math.abs(leaves.instanceColor.getX(1) - .6) < .001)
}
assert.ok(Math.abs(leaves.instanceColor.getX(1) - .2) < .001)
