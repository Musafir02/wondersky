// Retain every perimeter sample, including on the coarse side of a seam.
// Interior quads use two triangles. Boundary quads fan to the extra samples.
export function gridIndices(size, step, vertex) {
  const ids = []
  for (let x = 0; x < size; x += step) for (let z = 0; z < size; z += step) {
    const right = x + step, bottom = z + step
    if (step === 1 || (x && z && right < size && bottom < size)) {
      const a = vertex(x, z), b = vertex(x, bottom), c = vertex(right, z), d = vertex(right, bottom)
      ids.push(a, b, c, b, d, c)
      continue
    }
    const center = vertex(x + step / 2, z + step / 2)
    function edge(i, j, dx, dz, outer) {
      const stride = outer ? 1 : step
      for (let k = 0; k < step; k += stride) {
        ids.push(center, vertex(i + dx * k, j + dz * k),
          vertex(i + dx * (k + stride), j + dz * (k + stride)))
      }
    }
    edge(x, z, 0, 1, x === 0)
    edge(x, bottom, 1, 0, bottom === size)
    edge(right, bottom, 0, -1, right === size)
    edge(right, z, -1, 0, z === 0)
  }
  return new Uint16Array(ids)
}

// Keep the current level inside a small band to avoid flicker at thresholds.
export function distanceLevel(distance, limits, previous = 0) {
  let level = previous
  while (level < limits.length && distance > limits[level]) level++
  while (level > 0 && distance < limits[level - 1] * .9) level--
  return level
}
