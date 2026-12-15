import { readdir, readFile, writeFile } from 'node:fs/promises'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import { paraglide } from './paraglide.mjs'

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const folder = new URL('../../assts/', import.meta.url)
const wallClips = new URL('./animations/', import.meta.url)
const sources = new Map()
for (const directory of [folder, wallClips]) {
  for (const file of await readdir(directory)) {
    if (file.endsWith('.fbx')) sources.set(file, new URL(file, directory))
  }
}
const loader = new FBXLoader()
let character
const clips = []
for (const file of [...sources.keys()].sort()) {
  if (['Run To Dive.fbx', 'Flying.fbx'].includes(file)) continue
  const bytes = await readFile(sources.get(file))
  const fbx = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  const clip = fbx.animations[0]
  clip.name = file.slice(0, -4)
  if (clip.name === 'Idle') character = fbx
  const match = clips.find(other => other.tracks.length === clip.tracks.length &&
    other.tracks.every((t,i) => {
      const next = clip.tracks[i]
      return t.name === next.name && t.times.length === next.times.length &&
        t.times.every((v,j) => v === next.times[j]) && t.values.every((v,j) => Math.abs(v - next.values[j]) < 1e-5)
    }))
  if (match) {
    if (clip.name.length < match.name.length) match.name = clip.name
    continue
  }
  clips.push(clip)
}
character.name = 'Mixamo'
character.animations = []
character.updateMatrixWorld(true)
for (const mesh of character.children.filter(o => o.isSkinnedMesh)) {
  mesh.skeleton.bones = mesh.skeleton.bones.map(bone => {
    if (bone.parent.name !== bone.name) return bone
    const joint = bone.parent
    bone.removeFromParent()
    return joint
  })
  mesh.geometry.deleteAttribute('uv')
  mesh.geometry = mergeVertices(mesh.geometry, .00001)
  mesh.geometry.normalizeNormals()
  mesh.normalizeSkinWeights()
  const { color, name } = mesh.material
  mesh.material = new T.MeshStandardMaterial({ color, name, roughness: .54, metalness: .06 })
}
for (const bank of [0, -1, 1]) clips.push(paraglide(character, bank))
for (const clip of clips) {
  for (const track of clip.tracks) {
    if (!character.getObjectByName(track.name.split('.')[0])?.isBone) throw Error(track.name)
  }
  clip.optimize()
}
const scene = new T.Scene()
scene.add(...character.children)
const bytes = await new GLTFExporter().parseAsync(scene, {binary: true, animations: clips})
await writeFile(new URL('../public/maps/Mixamo.glb', import.meta.url), new Uint8Array(bytes))
console.log(clips.length, 'animations,', bytes.byteLength, 'bytes')
