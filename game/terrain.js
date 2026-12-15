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
function patch(x, z, step, height) {
  const positions = [],
    normals = [],
    dampness = [],
    indices = []
  const grid = new Map()
  function point(i, j) {
    const key = i + j * 129
    if (grid.has(key)) return grid.get(key)
    const a = x + i,
      b = z + j,
      index = positions.length / 3
    grid.set(key, index)
    const y = height(a, b)
    positions.push(a, y, b)
    dampness.push(moisture(a, b, y, height))
    normals.push(height(a - 1, b) - height(a + 1, b), 2, height(a, b - 1) - height(a, b + 1))
    return index
  }
  const size = 128
  for (let i = 0; i < size; i += step)
    for (let j = 0; j < size; j += step) {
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
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geom.setAttribute('bankMoisture', new T.Float32BufferAttribute(dampness, 1))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}
export function landscape(scene, mat, height) {
  const tiles = []
  for (let z = -1024; z < 512; z += 128)
    for (let x = -1024; x < 1024; x += 128) {
      tiles.push({ x, z, step: 0 })
    }
  return function update(pos) {
    for (const tile of tiles) {
      const { x, z } = tile
      const distance = Math.max(0, Math.abs(pos.x - x - 64) - 64, Math.abs(pos.z - z - 64) - 64)
      const cave = gorgeX >= x && gorgeX < x + 128 && gorgeZ >= z && gorgeZ < z + 128
      const ruins = x >= -384 && x <= -256 && (z === -128 || z === 0)
      const step = cave || distance < 24 || (ruins && distance < 160) ? 1 : distance < 135 || ruins ? 2 : distance < 350 ? 4 : 8
      if (tile.step === step) continue
      const geometry = patch(x, z, step, height)
      if (tile.mesh) {
        tile.mesh.geometry.dispose()
        tile.mesh.geometry = geometry
      } else {
        tile.mesh = new T.Mesh(geometry, mat)
        scene.add(tile.mesh)
      }
      tile.step = step
    }
  }
}
