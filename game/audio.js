import { belfry } from './blackpine.js'
import { lake, waterLevel } from './alpine.js'
import { gorgeX, gorgeZ } from './gorge-terrain.js'

export function soundscape() {
  let context,
    master,
    air,
    water,
    shower,
    noise,
    stepAt = 0,
    lastStep = 0,
    airborne = false,
    atTower = false,
    skid
  const button = document.getElementById('sound')
  function sound(type, freq, gain) {
    const node = context.createBufferSource()
    node.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    const level = context.createGain()
    level.gain.value = gain
    node.connect(filter).connect(level).connect(master)
    return { node, filter, level: level.gain }
  }
  function setup() {
    context = new AudioContext()
    master = context.createGain()
    master.connect(context.destination)
    noise = context.createBuffer(1, 8 * context.sampleRate, context.sampleRate)
    const a = noise.getChannelData(0)
    for (let i = 0; i < a.length; i++) a[i] = 2 * Math.random() - 1
    air = sound('lowpass', 540, 0.11)
    water = sound('bandpass', 890, 0.032)
    shower = sound('highpass', 1800, 0)
    skid = sound('bandpass', 680, 0)
    for (const layer of [air, water, skid, shower]) {
      layer.node.loop = true
      layer.node.start()
    }
  }
  button.onclick = async () => {
    if (!context) setup()
    const play = !button.classList.contains('on')
    if (play) await context.resume()
    else await context.suspend()
    button.classList.toggle('on', play)
    button.setAttribute('aria-label', play ? 'Mute sound' : 'Turn sound on')
  }
  return (player, time, paused, step, weather) => {
    if (context?.state !== 'running') return
    const now = context.currentTime
    master.gain.setTargetAtTime(paused ? 0 : 1, now, 0.08)
    air.filter.frequency.value = 470 + 175 * Math.sin(time * 0.69) + player.wing * player.speed * 55
    const river = Math.abs(player.x - 25 * Math.sin(player.z / 65) - 7 * Math.sin(player.z / 22))
    const falls = Math.hypot(player.x - gorgeX, player.z - gorgeZ - 10, player.y * .5)
    const spray = Math.max(0, 1 - falls / 115) ** 2
    water.filter.frequency.value = 890 - spray * 490
    const shore = Math.hypot((player.x - lake.x) / lake.rx, (player.z - lake.z) / lake.rz)
    const lapping = Math.max(0, 1 - 2 * Math.abs(shore - 1) - Math.abs(player.y - lake.level) / 30)
    water.level.value = .54 * spray + .1 * lapping +
      0.13 * Math.max(0, Math.min(1, (51 - river) / 42, (270 + player.z) / 25), player.z > 210 ? 0.86 : 0)
    skid.level.setTargetAtTime(player.sliding && player.grounded ? 0.018 * player.speed : 0, now, 0.035)
    if (paused) return
    shower.level.setTargetAtTime(weather.rain * 0.09, now, 0.09)
    air.level.setTargetAtTime(0.11 + 0.14 * weather.cloud + 0.18 * player.wing, now, 0.18)
    const distance = Math.hypot(player.x-belfry[0], player.z-belfry[1])
    if (distance > 16) atTower = false
    if (!atTower && player.grounded && distance < 4.2) {
      atTower = true
      // A low hum and inharmonic upper partials decay at different rates.
      for (const [hz, amount, length] of [[174,.065,5],[348,.09,4],[415,.04,3],[522,.03,2],[703,.024,1.4]]) {
        const tone = context.createOscillator()
        const gain = context.createGain()
        tone.frequency.value = hz
        gain.gain.setValueAtTime(0,now)
        gain.gain.linearRampToValueAtTime(amount,now+.023)
        gain.gain.exponentialRampToValueAtTime(.0001,now+length)
        tone.connect(gain).connect(master)
        tone.start(now)
        tone.stop(now+length)
      }
    }
    if (weather.thunder) {
      const thunder = sound('lowpass', 185, 0.01)
      thunder.node.start(now)
      thunder.level.exponentialRampToValueAtTime(1.25, now + 0.09)
      thunder.level.exponentialRampToValueAtTime(0.001, now + 4)
      thunder.filter.frequency.exponentialRampToValueAtTime(48, now + 3)
      thunder.node.stop(now + 4)
    }
    const landed = airborne && (player.grounded || player.swim)
    airborne = player.air
    const contact = step !== lastStep
    lastStep = step
    if (
      !landed &&
      (player.sliding ||
        player.air ||
        player.climb ||
        player.speed < 0.4 ||
        (player.swim ? time < stepAt : !contact))
    )
      return
    const wet = player.y < waterLevel(player.x, player.z) + 0.04
    const foot = sound(
      'bandpass',
      wet ? 1280 : landed ? 215 : 350 + Math.random() * 180,
      landed ? 0.38 : 0.21,
    )
    foot.node.start(now, Math.random() * 4)
    foot.level.exponentialRampToValueAtTime(0.001, now + (wet ? 0.46 : 0.16))
    foot.node.stop(now + 0.5)
    stepAt = time + 0.6
  }
}
