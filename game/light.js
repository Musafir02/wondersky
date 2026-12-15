import * as T from 'three'
import { uniforms } from '../src/world.js'

export function regionalShadows(renderer, scene, compact) {
  const size = compact ? 1024 : 2048
  const map = new T.WebGLRenderTarget(size, size, { depthTexture: new T.DepthTexture(size, size) })
  map.depthTexture.compareFunction = T.LessEqualCompare
  map.depthTexture.magFilter = map.depthTexture.minFilter = T.LinearFilter
  const light = new T.OrthographicCamera(-244, 244, 244, -244, 1, 610)
  const depth = new T.MeshDepthMaterial({ side: T.BackSide })
  const target = new T.Vector3(-158, 26, 0)
  const last = new T.Vector3()
  light.layers.set(3)
  uniforms.stoneLight = { value: new T.Matrix4() }
  uniforms.stoneDepth = { value: map.depthTexture }
  return function update(player) {
    // Reuse the village shadow map when the hiker crosses into the east.
    const east = player.x > (target.x > 0 ? 105 : 130) && player.z > 0
    if (east !== (target.x > 0)) {
      if (east) target.set(306, 23, 162)
      else target.set(-158, 26, 0)
      last.set(0,0,0)
    }
    const sun = uniforms.sun.value
    if (last.distanceToSquared(sun) < .000004 && last.y * sun.y > 0) return
    last.copy(sun)
    light.position.copy(sun).multiplyScalar(sun.y < 0 ? -305 : 305).add(target)
    light.lookAt(target)
    scene.overrideMaterial = depth
    renderer.setRenderTarget(map)
    renderer.render(scene, light)
    renderer.setRenderTarget(null)
    scene.overrideMaterial = null
    uniforms.stoneLight.value.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
  }
}

// An orthographic depth pass covering just the hiker. Sample it in world
// space on both sides of tile boundaries, even when the terrain LOD changes.
export function shadowPass(renderer, scene, avatar) {
  const light = new T.OrthographicCamera(-1.85, 1.85, 1.85, -1.85, 0.1, 15)
  const map = new T.WebGLRenderTarget(256, 256, { depthTexture: new T.DepthTexture(256, 256) })
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide })
  avatar.traverse((o) => o.layers.enable(2))
  light.layers.set(2)
  const matrix = new T.Matrix4()
  uniforms.hikerLight = { value: matrix }
  uniforms.hikerDepth = { value: map.depthTexture }
  return function draw(p) {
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
