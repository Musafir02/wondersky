import * as T from 'three'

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

// Three updates the camera matrices before this callback and uploads the instance
// attributes afterwards. Rebuild from the full set for each camera, never from
// the previous pass (a reflection can see objects behind the main camera).
export function instanceCulling(scene, occlusion) {
  const batches = []
  const projection = new T.Matrix4()
  const view = new T.Frustum()
  const previous = scene.onBeforeRender
  scene.onBeforeRender = function (renderer, world, camera, target) {
    previous.call(this, renderer, world, camera, target)
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const hidden = occlusion?.(camera)
    for (const batch of batches) {
      if (camera.layers.test(batch.mesh.layers)) batch.select(view, projection, camera, hidden)
    }
  }
  return function register(mesh, { padding = 0, rocks = false, branches = false } = {}) {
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
      }
    }
    function select(frustum, projection, camera, hidden) {
      let selection = selections.get(camera)
      if (!selection) {
        selection = { view: new T.Matrix4(), ids: new Int32Array(capacity) }
        selections.set(camera, selection)
      }
      if (selection.revision !== revision || selection.hidden !== hidden || !selection.view.equals(projection)) {
        selection.revision = revision
        selection.hidden = hidden
        selection.view.copy(projection)
        selection.length = 0
        if (count && frustum.intersectsBox(group) && !hidden?.(group)) {
          for (let i = 0; i < count; i++) {
            box.min.fromArray(bounds, i * 6)
            box.max.fromArray(bounds, i * 6 + 3)
            if (!frustum.intersectsBox(box) || (rocks && hidden?.(box))) continue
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
}
