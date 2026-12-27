// Ordered from lowest to highest. Keep worker imports free of browser dependencies.
export const levels = ['potato', 'low', 'medium', 'high']
export let quality = 3
export let multisampled = true
export const tier = (...values) => values[quality]

// Match both sides of the conifer fade and CPU selection to avoid gaps.
export const treeRange = () => tier(.55, .72, .87, 1)
// Stable seed prefixes let streaming drop distant roots without reshuffling
// the survivors. The last 4% fade into the terrain between 35 and 65 m.
export const grassRange = { near: 5, full: 15, reduced: 35, far: 65 }
export const grassBlades = () => tier(8, 9, 10, 12)
export function grassReach(seed) {
  if (seed < .04) return 51 + seed * 350
  if (seed < .2) return 25 + seed * 50
  return 15 + seed * 6
}

export function graphics() {
  const menu = document.getElementById('graphics')
  const apply = document.getElementById('applyGraphics')
  const key = 'wondersky.graphics'
  const url = new URL(location.href)
  let saved
  try { saved = localStorage.getItem(key) } catch {}
  const choice = url.searchParams.get('quality') ?? saved
  const initial = levels.includes(choice) ? choice : 'auto'
  menu.value = initial
  menu.onchange = () => { apply.hidden = menu.value === initial }
  apply.onclick = () => {
    try { localStorage.setItem(key, menu.value) } catch {}
    url.searchParams.set('quality', menu.value)
    location.replace(url.href)
  }
  const auto = initial === 'auto'
  const compact = matchMedia('(pointer:coarse)').matches
  // Choose MSAA before creating the context. Auto uses the measured frame
  // interval for subsequent adjustments, not a GPU model lookup table.
  function configure(renderer) {
    const gl = renderer.getContext()
    multisampled = gl.getContextAttributes().antialias
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const device = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'WebGL 2'
    const software = /swiftshader|llvmpipe|software rasterizer|basic render/i.test(device)
    quality = auto ? (software || compact ? 1 : 2) : levels.indexOf(initial)
    const status = document.getElementById('graphicsStatus')
    status.title = device
    let scale = tier(.55, .75, .9, 1)
    let previous = 0, elapsed = 0, samples = 0
    // Accumulate all shadow, mirror and main draws in the same frame.
    renderer.info.autoReset = false
    const profile = document.getElementById('renderStats')
    let calls = 0, triangles = 0
    function resize() {
      const budget = compact ? 1200000 : 2600000
      const cap = Math.sqrt(budget / (innerWidth * innerHeight))
      const ratio = Math.min(devicePixelRatio, 2, quality === 3 ? Math.max(1, cap) : cap)
      renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio * scale)
      renderer.domElement.style.width = innerWidth + 'px'
      renderer.domElement.style.height = innerHeight + 'px'
      status.textContent = [software ? 'Software rendering' : 'WebGL 2', levels[quality],
        renderer.domElement.width + ' × ' + renderer.domElement.height].join(' · ')
    }
    function sample(now) {
      const dt = previous && now ? now - previous : 0
      previous = now
      if (dt) {
        calls += renderer.info.render.calls
        triangles += renderer.info.render.triangles
        elapsed += dt
        samples++
      }
      renderer.info.reset()
      if (now && (samples < 6 || elapsed < 1000)) return
      if (samples) {
        const average = elapsed / samples
        profile.textContent = [Math.round(average) + ' ms/frame', Math.round(calls / samples) + ' draws',
          Math.round(triangles / samples / 1000) + 'k triangles'].join(' · ')
        if (auto && now) {
          const next = average > 38 ? Math.max(.6, scale - .1) :
            average < 25 ? Math.min(1, scale + .05) : scale
          if (next !== scale) {
            scale = next
            resize()
          }
        }
      }
      elapsed = samples = calls = triangles = 0
    }
    return { resize, sample }
  }
  return { configure, antialias: initial === 'high' }
}
