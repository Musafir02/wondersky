import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Retarget the game's joint rotations onto the rest axes of a local humanoid.
// An embedded GLB never needs to contact a remote texture or buffer server.
export async function loadModel(file, source) {
  if (file.size > 48000000) throw Error('Choose a GLB under 48 MB.')
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    if (!/^(blob:|data:)/i.test(url)) throw Error('Embed all textures and geometry in the GLB.')
    return url
  })
  const bytes = await file.arrayBuffer()
  if (new DataView(bytes).getUint32(0, true) !== 0x46546c67) throw Error('Select a binary GLB model.')
  const { scene } = await new GLTFLoader(manager).parseAsync(bytes, '')
  const nodes = new Map()
  scene.traverse((o) => {
    const id = o.name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/^mixamorig[0-9]*/, '')
    nodes.set(id, o)
    o.layers.enable(2)
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  const find = (...names) => names.map((n) => nodes.get(n)).find(Boolean)
  const hips = find('hips', 'pelvis'),
    spine = find('spine', 'chest'),
    head = find('head')
  const limbs = source.limbs.map((s, i) => {
    const pre = i ? 'left' : 'right'
    const node = (...names) => find(...names.map((n) => pre + n))
    return {
      s,
      thigh: node('upleg', 'upperleg', 'thigh'),
      shin: node('leg', 'lowerleg', 'shin'),
      foot: node('foot'),
      toe: node('toebase', 'toe'),
      arm: node('arm', 'upperarm'),
      elbow: node('forearm', 'lowerarm'),
      hand: node('hand'),
      finger: node('handmiddle3'),
    }
  })
  if (!hips || !spine || !head || limbs.some(({ thigh, shin, foot, arm, elbow, hand }) => !(thigh && shin && foot && arm && elbow && hand)))
    throw Error('Choose a Y-up humanoid GLB with Mixamo joint names, including feet and hands.')
  const root = new T.Group(),
    fit = new T.Group()
  root.add(fit)
  fit.add(scene)
  const pos = (o) => o.getWorldPosition(new T.Vector3())
  const lateral = pos(limbs[0].thigh).sub(pos(limbs[1].thigh))
  fit.rotation.y = Math.atan2(lateral.z, lateral.x) + Math.PI
  root.updateMatrixWorld(true)
  const bounds = new T.Box3().setFromObject(scene, true)
  const scale = 1.81 / (bounds.max.y - bounds.min.y)
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Empty model.')
  const center = pos(hips)
  fit.scale.setScalar(scale)
  fit.position.set(-center.x, -center.y, -center.z).multiplyScalar(scale)
  root.updateMatrixWorld(true)
  const { thigh, shin, foot } = limbs[0]
  const upper = pos(thigh).distanceTo(pos(shin))
  const lower = pos(shin).distanceTo(pos(foot))
  const sole = pos(foot).y + (center.y - bounds.min.y) * scale
  const standing = sole + (upper + lower) * .966
  const links = []
  function link(name, node, target, child) {
    const rest = node.getWorldQuaternion(new T.Quaternion())
    const wall = source.wallBones?.get(name)
    const correction = wall?.inverseBind.clone().multiply(rest)
    if (child) {
      const axis = pos(child).sub(pos(node)).normalize()
      rest.premultiply(new T.Quaternion().setFromUnitVectors(axis, new T.Vector3(0, -1, 0)))
    }
    links.push({ node, target, rest, wall, correction, localRest: node.quaternion.clone() })
  }
  link('Hips', hips, source.pelvis)
  link('Spine', spine, source.body)
  link('Head', head, source.head)
  for (const [i, limb] of limbs.entries()) {
    const { s, thigh, shin, foot, arm, elbow, hand } = limb
    const side = i ? 'Left' : 'Right'
    link(side + 'UpLeg', thigh, s.thigh, shin)
    link(side + 'Leg', shin, s.shin, foot)
    link(side + 'Foot', foot, s.boot)
    link(side + 'Arm', arm, s.arm, elbow)
    link(side + 'ForeArm', elbow, s.elbow, hand)
    link(side + 'Hand', hand)
  }
  const q = new T.Quaternion(), inv = new T.Quaternion()
  const wallRotation = new T.Quaternion(), hipPosition = new T.Vector3()
  function pose(wallWeight = 0) {
    root.position.set(0, source.pelvis.position.y, 0)
    if (wallWeight > .001) {
      source.wallBones.get('Hips').bone.getWorldPosition(hipPosition)
      root.position.lerp(root.parent.worldToLocal(hipPosition), wallWeight)
    }
    for (const { node, target, rest, wall, correction, localRest } of links) {
      node.parent.getWorldQuaternion(inv).invert()
      if (target) {
        target.getWorldQuaternion(q)
        node.quaternion.copy(inv).multiply(q).multiply(rest)
      } else node.quaternion.copy(localRest)
      if (wall && wallWeight > .001) {
        wall.bone.getWorldQuaternion(wallRotation)
        node.quaternion.slerp(inv.multiply(wallRotation).multiply(correction), wallWeight)
      }
    }
  }
  function dispose() {
    root.removeFromParent()
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const mat of [o.material].flat().filter(Boolean)) {
        for (const v of Object.values(mat)) if (v?.isTexture) v.dispose()
        mat.dispose()
      }
    })
  }
  function grip(index, point) {
    return limbs[index].hand.localToWorld(point.set(0, -0.064 / scale, 0))
  }
  const contacts = {
    probes: [{ bone: hips, radius: .14 }, { bone: spine, radius: .14 }, { bone: head, radius: .12 }],
    // The wall clip's contact frames are ordered left side first.
    chains: [...limbs].reverse().flatMap(({ arm, elbow, hand, finger, thigh, shin, foot, toe }) => [
      { upper: arm, lower: elbow, end: hand, tip: finger, radius: .045 },
      { upper: thigh, lower: shin, end: foot, tip: toe, radius: .065 },
    ]),
  }
  return { root, pose, dispose, upper, lower, sole, standing, grip, feet: limbs.map(limb => limb.foot), contacts }
}
