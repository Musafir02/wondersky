import { distanceLevel, gridIndices } from '../src/grid-lod.js'
import { tier } from './quality.js'
import { cellBounds, selectBlocks } from '../src/visibility.js'
export { selectBlocks }
import * as T from 'three'
import { gorgeX, gorgeZ, lip, streamCenter } from './gorge-terrain.js'
import { waterLevel } from './alpine.js'

// Sample the actual water planes, including the raised stream above the falls.
export function surfaceLevel(x, z) {
  const localZ = z - gorgeZ
  if (localZ >= -47 && localZ <= -1 && Math.abs(x - gorgeX - streamCenter(localZ)) <= 15) return lip
  return waterLevel(x, z)
}

// Search a three-metre disk in order of distance, once when a tile is built.
const bankOffsets = []
for (let dz = -3; dz <= 3; dz++) {
  for (let dx = -3; dx <= 3; dx++) {
    const distance = Math.hypot(dx, dz)
    if (distance > 0 && distance <= 3) bankOffsets.push({ dx, dz, distance })
  }
}
bankOffsets.sort((a, b) => a.distance - b.distance)

function moisture(x, z, y, height) {
  const level = surfaceLevel(x, z)
  const rise = y - level
  if (rise >= 1.5) return 0
  if (rise <= 0) return 1
  for (const { dx, dz, distance } of bankOffsets) {
    if (surfaceLevel(x + dx, z + dz) !== level) continue
    if (height(x + dx, z + dz) <= level) return (1 - distance / 4) * (1 - rise / 1.5)
  }
  return 0
}

// Keep every border sample regardless of the interior spacing. Neighbours
// can then switch detail independently, even on a near-vertical snow face.
export function patchData(x, z, step, height) {
  const positions = [],
    normals = [],
    dampness = [],
    indices = []
  const grid = new Map()
  const strips = []
  let strip
  function point(i, j) {
    const key = i + j * 129
    let index = grid.get(key)
    const y = index === undefined ? height(x + i, z + j) : positions[index * 3 + 1]
    strip.low = Math.min(strip.low, y)
    strip.high = Math.max(strip.high, y)
    if (index !== undefined) return index
    const a = x + i,
      b = z + j
    index = positions.length / 3
    grid.set(key, index)
    positions.push(a, y, b)
    dampness.push(moisture(a, b, y, height))
    normals.push(height(a - 1, b) - height(a + 1, b), 2, height(a, b - 1) - height(a, b + 1))
    return index
  }
  const size = 128
  const width = step <= 2 ? 16 : Math.max(8, step)
  const depth = step <= 2 ? 16 : 128
  for (let a = 0; a < size; a += width) for (let b = 0; b < size; b += depth) {
    strip = { start: indices.length, low: Infinity, high: -Infinity, a, b, width, depth }
    strips.push(strip)
    for (let i = a; i < a + width; i += step) for (let j = b; j < b + depth; j += step) {
      if (z + j === gorgeZ - 1 && x + i >= gorgeX - 7 && x + i < gorgeX + 7) continue
      if (step === 1 || (i > 0 && j > 0 && i + step < size && j + step < size)) {
        const a = point(i, j),
          b = point(i, j + step),
          c = point(i + step, j),
          d = point(i + step, j + step)
        indices.push(a, b, c, b, d, c)
        continue
      }
      const center = point(i + step / 2, j + step / 2)
      function edge(a, b, dx, dz, outer) {
        const increment = outer ? 1 : step
        for (let k = 0; k < step; k += increment) {
          indices.push(
            center,
            point(a + dx * k, b + dz * k),
            point(a + dx * (k + increment), b + dz * (k + increment)),
          )
        }
      }
      edge(i, j, 0, 1, i === 0)
      edge(i, j + step, 1, 0, j + step === size)
      edge(i + step, j + step, 0, -1, i + step === size)
      edge(i + step, j, -1, 0, j === 0)
    }
  }
  return {
    positions: new Float32Array(positions), normals: new Float32Array(normals),
    dampness: new Float32Array(dampness), indices: new Uint16Array(indices), strips,
  }
}

export function geometryFor(x, z, { positions, normals, dampness, indices, strips }) {
  for (let i = 0; i < strips.length; i++) {
    const strip = strips[i]
    strip.end = strips[i + 1]?.start ?? indices.length
    strip.box = new T.Box3(
      new T.Vector3(x + strip.a, strip.low, z + strip.b),
      new T.Vector3(x + strip.a + strip.width, strip.high, z + strip.b + strip.depth),
    ).expandByScalar(.01)
  }
  // Large near tiles can span several LOD bands. Reuse their vertices
  // and switch individual 16 m blocks without rebuilding the entire tile.
  if (positions.length === 129 * 129 * 3) {
    const lookup = new Uint16Array(129 * 129)
    for (let i = 0; i < positions.length; i += 3) {
      lookup[positions[i] - x + 129 * (positions[i + 2] - z)] = i / 3
    }
    const limits = [tier(24, 32, 42, 54), tier(65, 82, 100, 125)]
    for (const block of strips) {
      // Preserve cave openings and steep vertical faces.
      if (block.end - block.start !== 16 * 16 * 6 || block.high - block.low > 12) continue
      const levels = [indices.subarray(block.start, block.end)]
      block.indicesAt = eye => {
        const level = distanceLevel(block.box.distanceToPoint(eye), limits, block.level)
        block.level = level
        return levels[level] ??= gridIndices(16, 1 << level,
          (i, j) => lookup[block.a + i + 129 * (block.b + j)])
      }
    }
  }
  const geom = new T.BufferGeometry()
  geom.userData.strips = strips
  geom.setAttribute('position', new T.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geom.setAttribute('bankMoisture', new T.BufferAttribute(dampness, 1))
  if (strips[0].depth < 128) {
    geom.userData.source = indices
    geom.setIndex(new T.BufferAttribute(new Uint16Array(indices.length), 1).setUsage(T.DynamicDrawUsage))
  } else geom.setIndex(new T.BufferAttribute(indices, 1))
  geom.computeBoundingSphere()
  geom.computeBoundingBox()
  geom.boundingBox.expandByScalar(.01)
  return geom
}
export function ridgeOcclusion(height) {
  const cuts = new Map()
  const eye = new T.Vector3()
  function lowest(x, z, acrossX) {
    const key = (x + 1024) * 4096 + (z + 1024) * 2 + Number(acrossX)
    let low = cuts.get(key)
    if (low === undefined) {
      low = Infinity
      for (let i = 0; i <= 8; i++) low = Math.min(low, acrossX ? height(x + i, z) : height(x, z + i))
      cuts.set(key, low)
    }
    return low
  }
  function hidden(box) {
    const { min, max } = box
    const acrossX = Math.abs(min.z + max.z - 2 * eye.z) > Math.abs(min.x + max.x - 2 * eye.x)
    const origin = acrossX ? eye.z : eye.x
    const side = acrossX ? eye.x : eye.z
    const a = (acrossX ? min.z : min.x) - origin
    const b = (acrossX ? max.z : max.x) - origin
    if (a * b <= 0) return false
    const near = Math.min(Math.abs(a), Math.abs(b))
    const far = Math.max(Math.abs(a), Math.abs(b))
    const left = (acrossX ? min.x : min.z) - side
    const right = (acrossX ? max.x : max.z) - side
    const rise = max.y - eye.y
    // Only use the 8 m ridge grid where the terrain still has every
    // 8 m sample. The coarsest tiles can interpolate across these ridges.
    for (let d = 16; d < near - 4 && d <= 210; d += Math.min(24, d * .55)) {
      const line = Math.round((origin + Math.sign(a) * d) / 8) * 8
      const delta = Math.abs(line - origin)
      const top = eye.y + rise * delta / (rise > 0 ? near : far) + .12
      const start = Math.floor((side + left * delta / (left < 0 ? near : far) - .02) / 8) * 8
      const end = side + right * delta / (right > 0 ? near : far) + .02
      if (end - start > 48) continue
      const x0 = acrossX ? start : line, x1 = acrossX ? end : line
      const z0 = acrossX ? line : start, z1 = acrossX ? line : end
      if (Math.min(eye.x, x0) <= gorgeX + 8 && Math.max(eye.x, x1) >= gorgeX - 8 &&
          Math.min(eye.z, z0) <= gorgeZ && Math.max(eye.z, z1) >= gorgeZ - 1) continue
      if (x0 < -1024 || x1 > 1024 || z0 < -1024 || z1 > 512) continue
      let blocked = true
      for (let pos = start; pos < end; pos += 8) {
        if (lowest(acrossX ? pos : line, acrossX ? line : pos, acrossX) <= top) {
          blocked = false
          break
        }
      }
      if (blocked) return true
    }
    return false
  }
  return function prepare(camera, player) {
    eye.copy(camera.position)
    const half = Math.tan(camera.fov * Math.PI / 360)
    const r = camera.near * Math.hypot(1, half, half * camera.aspect) + .05
    if (Math.hypot(player.x - eye.x, player.z - eye.z) + r > 22 ||
        eye.x < -1024 + r || eye.x > 1024 - r || eye.z < -1024 + r || eye.z > 512 - r) return null
    for (let x = Math.floor(eye.x - r); x <= Math.ceil(eye.x + r); x++) {
      for (let z = Math.floor(eye.z - r); z <= Math.ceil(eye.z + r); z++) {
        if (height(x, z) >= eye.y - r) return null
      }
    }
    return hidden
  }
}

export function landscape(scene, mat, height) {
  const tiles = []
  const mid = tier(66, 88, 112, 135), far = tier(170, 230, 300, 350)
  const limits = [24, mid, far, tier(420, 540, 680, 820)]
  for (let z = -1024; z < 512; z += 128)
    for (let x = -1024; x < 1024; x += 128) {
      tiles.push({ x, z, step: 0 })
    }
  const before = scene.onBeforeRender
  const previous = new T.Matrix4()
  let lastCamera, lastFloor, lastHidden, occlusion
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  scene.onBeforeRender = function (renderer, world, camera, target) {
    before.call(this, renderer, world, camera, target)
    if (!camera.layers.isEnabled(0)) return
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const floor = camera.userData.reflectionFloor ?? -Infinity
    const hidden = camera === occlusion?.camera ? occlusion.hidden : null
    if (hidden === lastHidden && camera === lastCamera && floor === lastFloor && previous.equals(projection)) return
    previous.copy(projection)
    lastCamera = camera
    lastFloor = floor
    lastHidden = hidden
    for (const { mesh } of tiles) {
      if (!mesh) continue
      const geometry = mesh.geometry
      const box = geometry.boundingBox
      if (box.max.y < floor || !frustum.intersectsSphere(geometry.boundingSphere) || !frustum.intersectsBox(box) || hidden?.(box)) {
        geometry.setDrawRange(0, 0)
        continue
      }
      const { strips, source } = geometry.userData
      if (source) {
        selectBlocks(geometry, frustum, floor, hidden, occlusion?.camera ?? camera)
        continue
      }
      let first = 0, last = strips.length - 1
      while (first <= last && (strips[first].box.max.y < floor || !frustum.intersectsBox(strips[first].box))) first++
      while (last >= first && (strips[last].box.max.y < floor || !frustum.intersectsBox(strips[last].box))) last--
      if (first > last) geometry.setDrawRange(0, 0)
      else geometry.setDrawRange(strips[first].start, strips[last].end - strips[first].start)
    }
  }
  const bounds = cellBounds(height, 128, .01)
  return function update(pos, chunks, context) {
    occlusion = context
    const camera = context?.camera
    if (camera) pos = camera.position
    const jobs = chunks ? [] : null
    for (const tile of tiles) {
      const { x, z } = tile
      if (camera && !context.view.intersectsBox(bounds(x, z))) continue
      const horizontal = Math.hypot(Math.max(0, Math.abs(pos.x - x - 64) - 64),
        Math.max(0, Math.abs(pos.z - z - 64) - 64))
      const distance = camera ? bounds(x, z).distanceToPoint(pos) : horizontal
      const cave = gorgeX >= x && gorgeX < x + 128 && gorgeZ >= z && gorgeZ < z + 128
      const ruins = x >= -384 && x <= -256 && (z === -128 || z === 0)
      const spacing = d => {
        if (cave) return 1
        if (ruins) return d < (tile.level === 1 ? 144 : 160) ? 1 : 2
        const level = distanceLevel(d, limits, tile.level)
        return level === 4 && horizontal < 375 ? 8 : 1 << level
      }
      const step = spacing(distance)
      tile.level = Math.log2(step)
      if (jobs) {
        for (const next of [spacing(distance - 18), spacing(distance + 18)]) {
          if (next !== step) jobs.push({ key: [x, z, next].join(), x, z, step: next })
        }
      }
      if (tile.step === step) continue
      const data = chunks?.take([x, z, step].join()) ?? patchData(x, z, step, height)
      const geometry = geometryFor(x, z, data)
      if (tile.mesh) {
        tile.mesh.geometry.dispose()
        tile.mesh.geometry = geometry
      } else {
        tile.mesh = new T.Mesh(geometry, mat)
        scene.add(tile.mesh)
      }
      lastCamera = null
      tile.step = step
    }
    if (jobs) chunks.prefetch('terrain', jobs)
  }
}
