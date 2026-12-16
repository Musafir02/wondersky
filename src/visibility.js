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
  return camera => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (previous.equals(projection)) return null
    previous.copy(projection)
    return view.setFromProjectionMatrix(projection)
  }
}

// Three updates the camera matrices before this callback and uploads the instance
// attributes afterwards. Rebuild from the full set for each camera, never from
// the previous pass (a reflection can see objects behind the main camera).
export function instanceCulling(scene) {
  const batches = []
  const projection = new T.Matrix4()
  const view = new T.Frustum()
  const previous = scene.onBeforeRender
  scene.onBeforeRender = function (renderer, world, camera, target) {
    previous.call(this, renderer, world, camera, target)
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const batch of batches) {
      if (camera.layers.test(batch.mesh.layers)) batch.select(view)
    }
  }
  return function register(mesh, padding = 0) {
    const capacity = mesh.instanceMatrix.count
    const matrices = new Float32Array(capacity * 16)
    const colors = mesh.instanceColor && new Float32Array(capacity * 3)
    const bounds = new Float32Array(capacity * 4)
    const visible = new Int32Array(capacity)
    const sphere = new T.Sphere()
    const group = new T.Box3()
    const box = new T.Box3()
    const matrix = new T.Matrix4()
    let count = 0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor?.setUsage(T.DynamicDrawUsage)
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    // We test the full group and each member below, including displaced leaves.
    mesh.frustumCulled = false
    function capture() {
      mesh.updateWorldMatrix(true, false)
      count = mesh.count
      matrices.set(mesh.instanceMatrix.array.subarray(0, count * 16))
      if (colors) colors.set(mesh.instanceColor.array.subarray(0, count * 3))
      visible.fill(-1)
      group.makeEmpty()
      for (let i = 0; i < count; i++) {
        matrix.fromArray(matrices, i * 16).premultiply(mesh.matrixWorld)
        box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix).getBoundingSphere(sphere)
        sphere.radius += padding
        sphere.center.toArray(bounds, i * 4)
        bounds[i * 4 + 3] = sphere.radius
        group.union(sphere.getBoundingBox(box))
      }
    }
    function select(frustum) {
      let n = 0, first = count
      if (count && frustum.intersectsBox(group)) {
        for (let i = 0; i < count; i++) {
          sphere.center.fromArray(bounds, i * 4)
          sphere.radius = bounds[i * 4 + 3]
          if (!frustum.intersectsSphere(sphere)) continue
          if (visible[n] !== i) {
            visible[n] = i
            first = Math.min(first, n)
            for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[n * 16 + k] = matrices[i * 16 + k]
            if (colors) {
              for (let k = 0; k < 3; k++) mesh.instanceColor.array[n * 3 + k] = colors[i * 3 + k]
            }
          }
          n++
        }
      }
      mesh.count = n
      if (first >= n) return
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!attr) continue
        attr.clearUpdateRanges()
        attr.addUpdateRange(first * attr.itemSize, (n - first) * attr.itemSize)
        attr.needsUpdate = true
      }
    }
    batches.push({ mesh, select })
    capture()
    return capture
  }
}
