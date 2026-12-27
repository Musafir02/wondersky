import * as T from 'three'

// One draw, with indices generated only for visible patches. The distant
// triangle fan retains every boundary vertex so wave displacement matches.
export function waterGrid(geometry, res, range) {
  const points = geometry.attributes.position
  const stride = res + 1, size = 8
  const index = geometry.index
  index.setUsage(T.DynamicDrawUsage)
  const patches = []
  for (let z = 0; z < res; z += size) {
    for (let x = 0; x < res; x += size) {
      const first = z * stride + x
      const min = new T.Vector3().fromBufferAttribute(points, first)
      const max = new T.Vector3().fromBufferAttribute(points, first + size * (stride + 1))
      patches.push({ first, box: new T.Box3(min, max).expandByScalar(.22) })
    }
  }
  function build(first, coarse) {
    const ids = []
    if (coarse) {
      const center = first + size / 2 * (stride + 1)
      let v = first
      for (const step of [stride, 1, -stride, -1]) {
        for (let k = 0; k < size; k++, v += step) ids.push(center, v, v + step)
      }
    } else {
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const a = first + j * stride + i
        ids.push(a, a + stride, a + 1, a + stride, a + stride + 1, a + 1)
      }
    }
    return new Uint16Array(ids)
  }
  return (view, eye) => {
    let count = 0, dirty = false
    for (const patch of patches) {
      if (!view.intersectsBox(patch.box)) {
        patch.offset = -1
        continue
      }
      const coarse = patch.box.distanceToPoint(eye) > range
      const level = coarse ? 'far' : 'near'
      const ids = patch[level] ??= build(patch.first, coarse)
      if (patch.offset !== count || patch.level !== level) {
        index.array.set(ids, count)
        patch.offset = count
        patch.level = level
        dirty = true
      }
      count += ids.length
    }
    geometry.setDrawRange(0, count)
    if (dirty) {
      index.clearUpdateRanges()
      index.addUpdateRange(0, count)
      index.needsUpdate = true
    }
    return count > 0
  }
}
