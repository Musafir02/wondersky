import { sampleHeight } from './core.js'
import { sampleCanopy, scatter } from './meadow.js'
import { pathAt } from '../game/regions.js'
import { patchData } from '../game/terrain.js'

let maps
const height = (x, z) => sampleHeight(maps.heights, x, z)
const canopy = (x, z) => sampleCanopy(maps.canopy, x, z)
const path = (x, z) => pathAt(x, z, maps.paths, maps.east)

self.onmessage = ({ data }) => {
  if (data.heights) {
    maps = data
    return
  }
  const transfer = []
  const results = data.map(({ key, x, z, step, side, count }) => {
    if (step) {
      const tile = patchData(x, z, step, height)
      transfer.push(tile.positions.buffer, tile.normals.buffer, tile.dampness.buffer, tile.indices.buffer)
      return [key, tile]
    }
    const roots = scatter(x, z, side, canopy, count, height, path)
    transfer.push(roots.buffer)
    return [key, roots]
  })
  self.postMessage(results, transfer)
}
