import * as T from 'three'

const size = 128
const density = 6
const range = size / (2 * density) - 1

export function vegetationContact(uniforms) {
  const pixels = new Uint8Array(size * size * 4)
  const texture = new T.DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  const center = new T.Vector3()
  uniforms.brushMap = { value: texture }
  uniforms.brushCenter = { value: center }
  const marks = new Map()
  let touching = false

  return function update(p, dt, ground) {
    const contact = p.grounded && !p.swim && !p.gliding && !p.climb && Math.abs(p.y - ground) < .32
    const dx = p.x - center.x, dz = p.z - center.z
    const distance = Math.hypot(dx, dz)
    const sweep = touching && distance < 2 && Math.abs(p.y - center.y) < 1
    const dirty = marks.size > 0 || contact
    center.set(p.x, p.y, p.z)
    touching = contact
    if (!dirty) return

    for (const [index, mark] of marks) {
      const release = Math.max(0, dt - mark.hold)
      mark.hold = Math.max(0, mark.hold - dt)
      mark.weight *= Math.exp(-release * mark.recovery)
      if (mark.weight < .012 || Math.abs(mark.x - p.x) > range || Math.abs(mark.z - p.z) > range) {
        pixels.fill(0, index, index + 4)
        marks.delete(index)
      }
    }

    if (contact) {
      const moving = sweep && distance > .001
      const ux = moving ? dx / distance : Math.sin(p.heading)
      const uz = moving ? dz / distance : -Math.cos(p.heading)
      const speed = Math.min(1, p.gait / 7.7)
      const slide = p.sliding
      const reach = slide ? .83 : p.low ? 1.18 : 1.82
      const radius = slide ? .87 : .54 + .19 * speed + .16 * p.land
      const force = slide ? 1 : Math.min(.96, .58 + .26 * speed + .32 * p.land)
      const recovery = slide ? 1.2 : 3.8 - 1.8 * speed
      const back = (sweep ? distance : 0) + (slide ? .36 : .06)
      const front = slide ? .62 : .09
      const extent = radius + Math.max(back, front)
      const endX = Math.floor((p.x + extent) * density)
      const endZ = Math.floor((p.z + extent) * density)
      for (let j = Math.floor((p.z - extent) * density); j <= endZ; j++) {
        for (let i = Math.floor((p.x - extent) * density); i <= endX; i++) {
          const x = (i + .5) / density, z = (j + .5) / density
          const a = x - p.x, b = z - p.z
          const along = Math.min(front, Math.max(-back, a * ux + b * uz))
          const rx = a - along * ux, rz = b - along * uz
          const d2 = (rx * rx + rz * rz) / (radius * radius)
          if (d2 >= 1) continue
          const weight = force * (slide ? 1 - d2 * d2 : 1 - d2) ** 2
          if (weight < .012) continue
          const index = ((j & (size - 1)) * size + (i & (size - 1))) * 4
          const old = marks.get(index)
          if (old && old.weight > weight) continue
          const push = slide ? .44 : .025 + speed * .12
          const vx = rx + ux * push, vz = rz + uz * push
          const length = Math.max(.065, Math.hypot(vx, vz))
          const mark = old || { x, z }
          mark.vx = vx / length
          mark.vz = vz / length
          mark.weight = weight
          mark.hold = slide ? .32 : 0
          mark.top = p.y + reach
          mark.recovery = recovery
          if (!old) marks.set(index, mark)
        }
      }
    }
    for (const [index, mark] of marks) {
      const pressure = Math.round(mark.weight * 255)
      pixels[index] = Math.round((mark.vx * .5 + .5) * pressure)
      pixels[index + 1] = Math.round((mark.vz * .5 + .5) * pressure)
      pixels[index + 2] = pressure
      pixels[index + 3] = Math.round(pressure * T.MathUtils.clamp(.5 + (mark.top - p.y) / 16, 0, 1))
    }
    texture.needsUpdate = true
  }
}

export const brushShader = `
uniform sampler2D brushMap;
uniform vec3 brushCenter;
vec3 contactAt(vec3 point){
  vec2 d=point.xz-brushCenter.xz;
  if(dot(d,d)>${(range ** 2).toFixed(2)}) return vec3(0.);
  vec4 mark=textureLod(brushMap,point.xz*${density / size},0.);
  if(mark.b<.01) return vec3(0.);
  float top=brushCenter.y+16.*(mark.a/mark.b-.5);
  float weight=(1.-smoothstep(top-.12,top+.18,point.y))*(1.-smoothstep(64.,${(range ** 2).toFixed(2)},dot(d,d)));
  return vec3(mark.rg*2.-mark.b,mark.b)*weight;
}
`
