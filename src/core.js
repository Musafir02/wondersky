// Selected deterministic helpers from the world-taste kit, MIT. See LICENSE.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export function hash32(a, b = 0, c = 0) {
  let h = 0x9e3779b9 ^ Math.imul(a | 0, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h ^= Math.imul(b | 0, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  h ^= Math.imul(c | 0, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 16), 0x165667b1)
  return (h ^ (h >>> 15)) >>> 0
}

export function mulberry32(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function sampleHeight(heightField, x, z) {
  const u = clamp(x + 1024, 0, 2047.999),
    v = clamp(z + 1024, 0, 2047.999)
  const i = Math.floor(u) + Math.floor(v) * 2049
  const a = u % 1,
    b = v % 1
  return (
    lerp(
      lerp(heightField[i], heightField[i + 1], a),
      lerp(heightField[i + 2049], heightField[i + 2050], a),
      b,
    ) / 64
  )
}
