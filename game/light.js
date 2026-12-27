import { tier, quality } from './quality.js'
import * as T from 'three'
import { regionalLight, uniforms } from '../src/world.js'

// Bake soft ambient contact only around the current viewpoint. Integer-metre
// shifts preserve texel alignment. Overlapping rocks share the darkest contact.
export function groundContacts() {
  const size = 512, span = 64, scale = size / span
  const data = new Uint8Array(size * size)
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  const origin = new T.Vector3(0, 0, 1 / span)
  uniforms.contactMap = { value: map }
  uniforms.contactUV = { value: origin }
  const shapes = []
  function register(x, z, angle, halfX, halfZ, building) {
    const radius = building ? Math.hypot(halfX, halfZ) + 1 : 1.4 * Math.max(halfX, halfZ)
    shapes.push({ x, z, c: Math.cos(angle), s: Math.sin(angle), halfX, halfZ, radius, building })
  }
  function stamp({ x, z, c, s, halfX, halfZ, radius, building }) {
    const u = (x - origin.x) * scale, v = (z - origin.y) * scale
    const extent = radius * scale
    const left = Math.max(0, Math.floor(u - extent)), right = Math.min(size, Math.ceil(u + extent))
    const top = Math.max(0, Math.floor(v - extent)), bottom = Math.min(size, Math.ceil(v + extent))
    for (let j = top; j < bottom; j++) {
      for (let i = left; i < right; i++) {
        const dx = (i + .5 - u) / scale, dz = (j + .5 - v) / scale
        const a = Math.abs(c * dx - s * dz), b = Math.abs(s * dx + c * dz)
        let occlusion
        if (building) {
          const edge = Math.hypot(Math.max(0, a - halfX), Math.max(0, b - halfZ))
          occlusion = .42 * (1 - T.MathUtils.smoothstep(edge, 0, .95))
        } else {
          const r = (a / halfX) ** 2 + (b / halfZ) ** 2
          occlusion = .48 * (1 - T.MathUtils.smoothstep(r, .24, 1.96))
        }
        const index = i + j * size
        data[index] = Math.max(data[index], Math.round(255 * occlusion))
      }
    }
  }
  let lastX, lastZ
  function update({ x, z }) {
    const cx = Math.round(x / 12) * 12, cz = Math.round(z / 12) * 12
    if (cx === lastX && cz === lastZ) return
    lastX = cx
    lastZ = cz
    origin.set(cx - span / 2, cz - span / 2, 1 / span)
    data.fill(0)
    for (const shape of shapes) {
      const limit = span / 2 + shape.radius
      if (Math.abs(shape.x - cx) < limit && Math.abs(shape.z - cz) < limit) stamp(shape)
    }
    map.needsUpdate = true
  }
  return { register, update }
}

function shadowMap(size) {
  const map = new T.WebGLRenderTarget(size, size, { depthTexture: new T.DepthTexture(size, size) })
  map.depthTexture.compareFunction = T.LessEqualCompare
  map.depthTexture.magFilter = map.depthTexture.minFilter = T.LinearFilter
  return map
}

// Apply the same filtered sunlight to both rigs, after skinning and before
// the material combines direct light with sky fill and emissive surfaces.
export function receiveSunlight(root) {
  const materials = new Set()
  root.traverse(node => {
    if (!node.isMesh) return
    for (const material of [node.material].flat()) {
      if (material.isMeshStandardMaterial) materials.add(material)
    }
  })
  for (const material of materials) {
    const compile = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':regional-light'
    material.onBeforeCompile = function (program, renderer) {
      compile.call(this, program, renderer)
      program.uniforms.stoneLight = uniforms.stoneLight
      program.uniforms.stoneDepth = uniforms.stoneDepth
      program.uniforms.pineLight = uniforms.pineLight
      program.uniforms.pineDepth = uniforms.pineDepth
      const varying = 'varying vec3 hikerPosition;\n'
      program.vertexShader = varying + program.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nhikerPosition = (modelMatrix * vec4(transformed, 1.)).xyz;',
      )
      program.fragmentShader = varying + regionalLight + program.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float visibility = sunshine(hikerPosition);
        reflectedLight.directDiffuse *= visibility;
        reflectedLight.directSpecular *= visibility;`,
      )
    }
  }
}

export function regionalShadows(renderer, scene, compact) {
  const size = Math.min(compact ? 1024 : 2048, tier(512, 1024, 1024, 2048))
  const grove = shadowMap(size)
  const local = new T.OrthographicCamera(-40, 40, 40, -40, 1, 181)
  local.layers.set(4)
  uniforms.pineLight = { value: new T.Matrix4() }
  uniforms.pineDepth = { value: grove.depthTexture }
  const focus = new T.Vector3(Infinity, Infinity, Infinity)
  const previousSun = new T.Vector3()
  function drawTrees(player, sun) {
    const dx = player.x - focus.x, dy = player.y + 6 - focus.y, dz = player.z - focus.z
    if (dx*dx + dy*dy + dz*dz < tier(64, 36, 16, 9) && previousSun.distanceToSquared(sun) < .000009 && previousSun.y * sun.y > 0) return
    focus.set(player.x, player.y + 6, player.z)
    previousSun.copy(sun)
    local.position.copy(sun).multiplyScalar(sun.y < 0 ? -90 : 90).add(focus)
    local.lookAt(focus)
    renderer.setRenderTarget(grove)
    renderer.render(scene, local)
    renderer.setRenderTarget(null)
    uniforms.pineLight.value.multiplyMatrices(local.projectionMatrix, local.matrixWorldInverse)
  }
  const maps = new Map()
  const light = new T.OrthographicCamera(-244, 244, 244, -244, 1, 610)
  const depth = new T.MeshDepthMaterial({ side: T.BackSide })
  const target = new T.Vector3(-158, 26, 0)
  light.layers.set(3)
  uniforms.stoneLight = { value: new T.Matrix4() }
  uniforms.stoneDepth = { value: null }
  return function update(player, castersChanged) {
    if (castersChanged) for (const entry of maps.values()) entry.last.setScalar(Infinity)
    const east = player.x > (target.x > 0 ? 105 : 130) && player.z > 0
    const coast = !east && player.z > (target.z > 200 ? 192 : 212)
    if (coast) target.set(-50, 15, 298)
    else if (east) target.set(306, 23, 162)
    else target.set(-158, 26, 0)
    const sun = uniforms.sun.value
    drawTrees(player, sun)
    let entry = maps.get(target.x)
    if (!entry) {
      entry = { map: shadowMap(size), last: new T.Vector3(), matrix: new T.Matrix4() }
      maps.set(target.x, entry)
    }
    const { map, last, matrix } = entry
    uniforms.stoneDepth.value = map.depthTexture
    uniforms.stoneLight.value = matrix
    if (last.distanceToSquared(sun) < .000004 && last.y * sun.y > 0) return
    last.copy(sun)
    light.position.copy(sun).multiplyScalar(sun.y < 0 ? -305 : 305).add(target)
    light.lookAt(target)
    scene.overrideMaterial = depth
    renderer.setRenderTarget(map)
    renderer.render(scene, light)
    renderer.setRenderTarget(null)
    scene.overrideMaterial = null
    matrix.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
  }
}

// An orthographic depth pass covering just the hiker. Sample it in world
// space on both sides of tile boundaries, even when the terrain LOD changes.
export function shadowPass(renderer, scene, avatar) {
  uniforms.hikerFocus = { value: new T.Vector3() }
  const focus = p => uniforms.hikerFocus.value.set(p.x, p.y + 1.05, p.z)
  if (quality < 2) return focus
  const light = new T.OrthographicCamera(-1.85, 1.85, 1.85, -1.85, 0.1, 15)
  const map = shadowMap(256)
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide })
  avatar.traverse((o) => o.layers.enable(2))
  light.layers.set(2)
  const matrix = new T.Matrix4()
  uniforms.hikerLight = { value: matrix }
  uniforms.hikerDepth = { value: map.depthTexture }
  return function draw(p) {
    focus(p)
    light.position.copy(uniforms.sun.value).multiplyScalar(uniforms.sun.value.y < 0 ? -6 : 6)
    light.position.x += p.x
    light.position.y += p.y + 0.8
    light.position.z += p.z
    light.lookAt(p.x, p.y + 0.8, p.z)
    scene.overrideMaterial = depth
    renderer.setRenderTarget(map)
    renderer.render(scene, light)
    renderer.setRenderTarget(null)
    scene.overrideMaterial = null
    matrix.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
  }
}
