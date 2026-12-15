import * as T from 'three'

const { sin, cos, PI } = Math
const rotation = (x, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))

export function paraglide(character, bank) {
  const joint = name => character.getObjectByName('mixamorig' + name)
  const rest = name => joint(name).getWorldQuaternion(new T.Quaternion())
  const times = Array.from({ length: 97 }, (_, i) => i / 24)
  const tracks = []
  const position = []
  const rotations = new Map()
  for (const time of times) {
    const t = time * PI / 2
    const world = new Map()
    function pose(name, target) {
      const node = joint(name)
      const parent = world.get(node.parent) || new T.Quaternion()
      const local = parent.clone().invert().multiply(target).normalize()
      world.set(node, target)
      if (!rotations.has(name)) rotations.set(name, [])
      rotations.get(name).push(...local.toArray())
    }
    function bend(name, x, y = 0, z = 0) {
      const node = joint(name)
      const parent = world.get(node.parent)
      pose(name, parent.clone().multiply(node.quaternion).multiply(rotation(x, y, z)))
    }
    position.push(-bank * 3 + 1.1 * sin(t), 94 + 1.15 * sin(2 * t), 1.6 * cos(t))
    pose('Hips', rotation(-.32 + .028 * cos(t), -.075 * bank, .035 * sin(t) + .045 * bank))
    bend('Spine', .095, -.045 * bank, .035 * bank)
    bend('Spine1', .065, 0, -.022 * sin(t))
    bend('Spine2', .052 + .014 * sin(2 * t))
    bend('Neck', .19, -.21 * bank)
    bend('Head', .092 + .03 * sin(t), -.19 * bank + .046 * sin(t), -.13 * bank)
    for (const side of [1, -1]) {
      const prefix = side > 0 ? 'Left' : 'Right'
      const pull = Math.max(0, -side * bank)
      const swing = sin(t + side * 1.2)
      bend(prefix + 'Shoulder', .085 + .025 * swing - .14 * pull)
      const arm = prefix + 'Arm'
      const forearm = prefix + 'ForeArm'
      const roll = -.59 * pull + .035 + .053 * swing
      const reach = rotation(0, -side * (.63 + .12 * pull), side * roll)
      pose(arm, reach.multiply(rest(arm)).multiply(rotation(0, -side * .94)))
      const lift = rotation(.36 + .17 * pull + .04 * cos(t), 0, side * (1.72 + .21 * pull))
      pose(forearm, lift.multiply(rest(forearm)).multiply(rotation(0, -side * 1.95)))
      bend(prefix + 'Hand', .06, -side * .25, side * .065)
      for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
        const base = prefix + 'Hand' + finger
        bend(base + '1', 1.14)
        bend(base + '2', 1.22)
        bend(base + '3', .78)
      }
      bend(prefix + 'HandThumb1', .58, -side * .13, side * .14)
      bend(prefix + 'HandThumb2', .67)
      bend(prefix + 'HandThumb3', .33)
      const knee = 1.19 + side * .07 + .043 * swing + .07 * pull
      const shin = -.15 + side * .08 + .085 * sin(t - .71 + side) + .085 * pull
      const spread = .095 + .015 * sin(2 * t)
      for (const [part, pitch, yaw, roll] of [
        ['UpLeg', -knee, .075 * side, side * spread],
        ['Leg', -shin, .09 * side, -side * .026],
        ['Foot', .27 - shin, .14 * side, 0],
      ]) {
        const name = prefix + part
        pose(name, rotation(pitch, yaw, roll).multiply(rest(name)))
      }
      bend(prefix + 'ToeBase', 0)
    }
  }
  tracks.push(new T.VectorKeyframeTrack('mixamorigHips.position', times, position))
  for (const [name, values] of rotations)
    tracks.push(new T.QuaternionKeyframeTrack('mixamorig' + name + '.quaternion', times, values))
  const name = bank === 0 ? 'Paragliding' : bank < 0 ? 'Glide Left' : 'Glide Right'
  return new T.AnimationClip(name, 4, tracks)
}
