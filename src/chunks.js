import ChunkWorker from './chunk-worker.js?worker&inline'

export function chunkStream(heights, uniforms) {
  let worker, busy = false
  const queue = new Map()
  const ready = new Map()
  const stats = { grass: 0, terrain: 0, generated: 0, failed: false }

  function stop() {
    worker?.terminate()
    worker = null
    stats.failed = true
    ready.clear()
    queue.clear()
  }
  function dispatch() {
    if (busy || !worker) return
    const jobs = []
    for (const [key, job] of queue) {
      if (ready.has(key)) continue
      jobs.push(job)
      if (jobs.length === 16 || job.step) break
    }
    if (!jobs.length) return
    busy = true
    worker.postMessage(jobs)
  }
  try {
    worker = new ChunkWorker()
    worker.onerror = worker.onmessageerror = stop
    worker.onmessage = ({ data }) => {
      for (const [key, value] of data) {
        if (queue.has(key)) ready.set(key, value)
      }
      stats.generated += data.length
      busy = false
      dispatch()
    }
    worker.postMessage({
      heights,
      canopy: uniforms.canopyMap.value.image.data,
      paths: uniforms.paths.value.image.data,
      east: uniforms.alpinePaths.value.image.data,
    })
  } catch {
    stop()
  }
  return {
    stats,
    get idle() { return !busy && ready.size === queue.size },
    prefetch(kind, jobs) {
      if (!worker) return
      for (const [key, job] of queue) if (job.kind === kind) queue.delete(key)
      for (const job of jobs) queue.set(job.key, { ...job, kind })
      for (const key of ready.keys()) if (!queue.has(key)) ready.delete(key)
    },
    // Submit only after both layers have discarded stale work for this view.
    dispatch,
    take(key) {
      const value = ready.get(key)
      if (value) stats[queue.get(key).kind]++
      ready.delete(key)
      queue.delete(key)
      return value
    },
  }
}
