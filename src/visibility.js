import { distanceLevel } from './grid-lod.js'
import * as T from 'three'
import { tier } from '../game/quality.js'

// Project a conservative bounding sphere using the nearest point on the box.
// This only drops tiny details. Orthographic shadow passes retain their casters.
export function pixelCutoff(camera, height) {
  if (!camera.isPerspectiveCamera || !height) return 0
  const mirror = camera.userData.reflectionFloor !== undefined
  const pixels = mirror ? tier(0, 0, 3, 0) : tier(4, 2, 1, 0)
  return (pixels / (height * camera.projectionMatrix.elements[5] * .5)) ** 2
}

const extent = new T.Vector3()
const nearest = new T.Vector3()
export function tooSmall(box, camera, cutoff) {
  if (!cutoff) return false
  const distance2 = box.clampPoint(camera.position, nearest).distanceToSquared(camera.position)
  return box.getSize(extent).lengthSq() < cutoff * distance2
}


// Plant vertices are displaced in the shader. Bound the roots once per cell,
// including the maximum reach of wind, ground slope and player contact.
export function plantCell(data, stride, padding) {
  const box = new T.Box3()
  const point = new T.Vector3()
  for (let i = 0; i < data.length; i += stride) box.expandByPoint(point.fromArray(data, i))
  box.expandByScalar(padding)
  return { data, box }
}

// Shared by the main-camera-only layers. A stationary view can keep the previous
// GPU buffers even while the wind, sun and contact texture continue to animate.
export function cameraView() {
  const previous = new T.Matrix4()
  const projection = new T.Matrix4()
  const view = new T.Frustum()
  let previousKey
  return (camera, key) => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (key === previousKey && previous.equals(projection)) return null
    previousKey = key
    previous.copy(projection)
    return view.setFromProjectionMatrix(projection)
  }
}

export function selectBlocks(geometry, frustum, floor, hidden, camera, cutoff) {
  const { strips, source } = geometry.userData
  const index = geometry.index
  let count = 0, first = source.length, end = 0
  for (const block of strips) {
    if (block.box.max.y < floor || !frustum.intersectsBox(block.box) ||
        hidden?.(block.box) || tooSmall(block.box, camera, cutoff)) {
      block.offset = -1
      continue
    }
    const lod = camera && block.indicesAt ? block.indicesAt(camera.position) : null
    const size = lod ? lod.length : block.end - block.start
    if (block.offset !== count || block.selected !== lod) {
      block.selected = lod
      block.offset = count
      first = Math.min(first, count)
      index.array.set(lod ?? source.subarray(block.start, block.end), count)
      end = count + size
    }
    count += size
  }
  geometry.setDrawRange(0, count)
  if (end) {
    index.clearUpdateRanges()
    index.addUpdateRange(first, end - first)
    index.needsUpdate = true
  }
}

// Builders emit adjacent faces in construction order. Keep one draw per mesh
// and compact the visible index ranges instead of splitting it into many draws.
// Only call for static buildings with world-space vertices.
export function buildingBlocks(geometry) {
  const source = geometry.index.array
  const positions = geometry.attributes.position
  const point = new T.Vector3()
  const strips = []
  for (let start = 0; start < source.length; start += 96) {
    const end = Math.min(start + 96, source.length)
    const box = new T.Box3()
    for (let i = start; i < end; i++) {
      box.expandByPoint(point.fromBufferAttribute(positions, source[i]))
    }
    strips.push({ start, end, box: box.expandByScalar(.01) })
  }
  geometry.computeBoundingBox()
  geometry.userData = { source, strips }
  geometry.setIndex(new T.BufferAttribute(new source.constructor(source.length), 1).setUsage(T.DynamicDrawUsage))
}

// Three updates the camera matrices before this callback and uploads the instance
// attributes afterwards. Rebuild from the full set for each camera, never from
// the previous pass (a reflection can see objects behind the main camera).
export function instanceCulling(scene, occlusion) {
  const batches = []
  const buildings = []
  const projection = new T.Matrix4()
  const view = new T.Frustum()
  const previous = scene.onBeforeRender
  scene.onBeforeRender = function (renderer, world, camera, target) {
    previous.call(this, renderer, world, camera, target)
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const hidden = occlusion?.(camera)
    const cutoff = pixelCutoff(camera, target?.height ?? renderer?.domElement.height)
    for (const entry of buildings) {
      const { mesh, matrix } = entry
      if (!camera.layers.test(mesh.layers)) continue
      if (entry.camera === camera && entry.hidden === hidden && entry.cutoff === cutoff &&
          matrix.equals(projection)) continue
      entry.camera = camera
      entry.cutoff = cutoff
      entry.hidden = hidden
      matrix.copy(projection)
      const geometry = mesh.geometry
      const floor = camera.userData.reflectionFloor ?? -Infinity
      if (geometry.boundingBox.max.y < floor || !view.intersectsBox(geometry.boundingBox)) {
        geometry.setDrawRange(0, 0)
      } else {
        // Drop subpixel architectural details even on the highest preset.
        const detail = camera.isPerspectiveCamera && renderer
          ? (2 / (renderer.domElement.height * camera.projectionMatrix.elements[5])) ** 2 : 0
        selectBlocks(geometry, view, floor, hidden, camera, Math.max(detail, cutoff))
      }
    }
    for (const batch of batches) {
      if (camera.layers.test(batch.mesh.layers)) batch.select(view, projection, camera, hidden, cutoff)
    }
  }
  function register(mesh, { padding = 0, rocks = false, branches = false, coarse, rangeByInstance } = {}) {
    const geometry = mesh.geometry
    const pine = !mesh.isInstancedMesh
    const attributes = pine ? [geometry.getAttribute('root')] : [mesh.instanceMatrix, mesh.instanceColor].filter(Boolean)
    const capacity = attributes[0].count
    const buffers = attributes.map(attribute => {
      attribute.setUsage(T.DynamicDrawUsage)
      return { attribute, source: new Float32Array(attribute.array.length) }
    })
    const bounds = new Float32Array(capacity * 6)
    const visible = new Int32Array(capacity)
    // Keep original instance order (including alpha-tested leaves) while
    // rejecting entire spatial cells before doing the per-instance tests.
    const cells = new Map()
    const membership = []
    const group = new T.Box3()
    const box = new T.Box3()
    const sphere = new T.Sphere()
    const matrix = new T.Matrix4()
    const selections = new WeakMap()
    let current, revision = 0, count = 0
    if (!pine && !geometry.boundingBox) geometry.computeBoundingBox()
    mesh.frustumCulled = false
    function capture() {
      revision++
      mesh.updateWorldMatrix(true, false)
      count = pine ? geometry.instanceCount : mesh.count
      for (const { attribute, source } of buffers) {
        source.set(attribute.array.subarray(0, count * attribute.itemSize))
      }
      visible.fill(-1, 0, count)
      cells.clear()
      membership.length = 0
      group.makeEmpty()
      const data = buffers[0].source
      for (let i = 0; i < count; i++) {
        if (pine) {
          const k = i * 4, x = data[k], z = data[k + 1], h = data[k + 2], y = Math.floor(data[k + 3]) / 64
          const radius = branches ? .42 * h + .42 : .35 * h
          box.min.set(x - radius, branches ? y - .24 * h - .42 : y, z - radius)
          box.max.set(x + radius, y + h * (branches ? 1.12 : 1), z + radius)
        } else {
          matrix.fromArray(data, i * 16).premultiply(mesh.matrixWorld)
          box.copy(geometry.boundingBox).applyMatrix4(matrix)
          if (padding) {
            box.getBoundingSphere(sphere)
            sphere.radius += padding
            sphere.getBoundingBox(box)
          }
        }
        box.min.toArray(bounds, i * 6)
        box.max.toArray(bounds, i * 6 + 3)
        group.union(box)
        if (count >= 64) {
          const x = Math.floor((box.min.x + box.max.x) / 64)
          const z = Math.floor((box.min.z + box.max.z) / 64)
          const key = x * 65536 + z
          let cell = cells.get(key)
          if (!cell) {
            cell = { box: new T.Box3(), visible: false }
            cells.set(key, cell)
          }
          cell.box.union(box)
          membership.push(cell)
        }
      }
    }
    const rockLimits = [tier(32, 54, 95, 155)]
    function select(frustum, projection, camera, hidden, cutoff) {
      let selection = selections.get(camera)
      if (!selection) {
        selection = { view: new T.Matrix4(), ids: new Int32Array(capacity) }
        selections.set(camera, selection)
      }
      if (coarse) {
        selection.level = distanceLevel(group.distanceToPoint(camera.position), rockLimits, selection.level)
        mesh.geometry = selection.level ? coarse : geometry
      }
      if (selection.cutoff !== cutoff || selection.revision !== revision || selection.hidden !== hidden || !selection.view.equals(projection)) {
        selection.cutoff = cutoff
        selection.revision = revision
        selection.hidden = hidden
        selection.view.copy(projection)
        selection.length = 0
        if (count && frustum.intersectsBox(group) && !hidden?.(group)) {
          for (const cell of cells.values()) {
            cell.visible = frustum.intersectsBox(cell.box) && !hidden?.(cell.box)
          }
          for (let i = 0; i < count; i++) {
            if (membership.length && !membership[i].visible) continue
            box.min.fromArray(bounds, i * 6)
            box.max.fromArray(bounds, i * 6 + 3)
            if (!frustum.intersectsBox(box) || tooSmall(box, camera, cutoff) || (rocks && hidden?.(box))) continue
            if (rangeByInstance && camera.isPerspectiveCamera &&
                box.distanceToPoint(camera.position) > rangeByInstance(i)) continue
            selection.ids[selection.length++] = i
          }
        }
      } else if (selection === current) return
      current = selection
      let first = count, end = 0
      const n = selection.length
      for (let j = 0; j < n; j++) {
        const i = selection.ids[j]
        if (visible[j] === i) continue
        visible[j] = i
        first = Math.min(first, j)
        end = j + 1
        for (const { attribute, source } of buffers) {
          const size = attribute.itemSize
          for (let k = 0; k < size; k++) attribute.array[j * size + k] = source[i * size + k]
        }
      }
      if (pine) geometry.instanceCount = n
      else mesh.count = n
      if (!end) return
      for (const { attribute } of buffers) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(first * attribute.itemSize, (end - first) * attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
    batches.push({ mesh, select })
    capture()
    return capture
  }
  register.building = mesh => {
    if (!mesh.userData.staticBuilding) return
    buildingBlocks(mesh.geometry)
    buildings.push({ mesh, matrix: new T.Matrix4() })
  }
  register.buildings = () => {
    scene.traverse(register.building)
    scene.addEventListener('childadded', event => register.building(event.child))
  }
  return register
}

// Bilinear terrain heights stay within the extrema of the grid samples.
// Cache bounds separately so a view test never needs to build the mesh.
export function cellBounds(height, size, padding, spill = 0) {
  const cache = new Map()
  return (x, z) => {
    const key = x * 65536 + z
    if (cache.has(key)) return cache.get(key)
    let low = Infinity, high = -Infinity
    for (let i = x - spill; i <= x + size + spill; i++) {
      for (let j = z - spill; j <= z + size + spill; j++) {
        const y = height(i, j)
        low = Math.min(low, y)
        high = Math.max(high, y)
      }
    }
    const box = new T.Box3(new T.Vector3(x - spill, low, z - spill),
      new T.Vector3(x + size + spill, high, z + size + spill)).expandByScalar(padding)
    cache.set(key, box)
    return box
  }
}

// Only the main view may trigger construction. Secondary passes can reuse
// existing meshes, but must not populate unseen parts of the map.
const pending = new WeakMap()
export function deferMesh(scene, box, build) {
  if (!pending.has(scene)) pending.set(scene, new Set())
  pending.get(scene).add({ box, build })
}

export function streamMeshes(scene, view) {
  const batches = pending.get(scene)
  if (!batches) return false
  let changed = false
  for (const batch of batches) {
    if (!view.intersectsBox(batch.box)) continue
    batch.build()
    batches.delete(batch)
    changed = true
  }
  return changed
}
