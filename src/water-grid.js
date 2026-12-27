import { distanceLevel, gridIndices } from './grid-lod.js'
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
      patches.push({ first, levels: [], box: new T.Box3(min, max).expandByScalar(.22) })
    }
  }
  const limits = [range * .55, range]
  const steps = [1, 4, 8]
  return (view, eye) => {
    let count = 0, dirty = false
    for (const patch of patches) {
      if (!view.intersectsBox(patch.box)) {
        patch.offset = -1
        continue
      }
      const level = distanceLevel(patch.box.distanceToPoint(eye), limits, patch.level)
      const ids = patch.levels[level] ??= gridIndices(size, steps[level], (x, z) => patch.first + z * stride + x)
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
