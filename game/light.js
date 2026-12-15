import * as T from 'three'
import { uniforms } from '../src/world.js'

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
