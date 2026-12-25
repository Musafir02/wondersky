import { quality } from './quality.js'
import * as T from 'three'

export function reflectionCache(render, camera, uniforms) {
  const previous = new T.Vector3()
  const rotation = new T.Quaternion()
  const projection = new T.Matrix4()
  const lastLight = new T.Vector3()
  const lastSun = new T.Vector3()
  const lastSky = new T.Vector4()
  let basin, lastFrame = -Infinity
  return (frame, nearWater, dirty) => {
    if (quality < 2) return false
    const distance = previous.distanceToSquared(camera.position)
    const alpine = camera.position.x > 380 && camera.position.z < -390
    const changed = dirty || basin !== alpine || !projection.equals(camera.projectionMatrix) ||
      Math.abs(rotation.dot(camera.quaternion)) < .999988 ||
      lastLight.distanceToSquared(uniforms.lightTint.value) > .001 ||
      lastSun.distanceToSquared(uniforms.sun.value) > .001 ||
      lastSky.w !== uniforms.skyState.value.w || Math.abs(lastSky.z - uniforms.skyState.value.z) > .03
    if (!changed && distance <= .16 && !(nearWater && frame % 2 === 0) &&
        !(distance > .0001 && frame % 3 === 0) && frame % 36 !== 0) return false
    if (quality === 2 && basin === alpine && !dirty && distance < 2.25 &&
        projection.equals(camera.projectionMatrix) && Math.abs(rotation.dot(camera.quaternion)) > .998 &&
        frame - lastFrame < 3) return false
    if (render() === false) return false
    lastFrame = frame
    basin = alpine
    previous.copy(camera.position)
    rotation.copy(camera.quaternion)
    projection.copy(camera.projectionMatrix)
    lastLight.copy(uniforms.lightTint.value)
    lastSun.copy(uniforms.sun.value)
    lastSky.copy(uniforms.skyState.value)
    return true
  }
}
