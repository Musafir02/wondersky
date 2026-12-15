import { clamp } from '../src/core.js'

// Distances in metres, velocities in m/s. Slightly elevated game gravity keeps
// a full-height leap short enough for a follow camera in tight terrain.
export const gravity = 18.5
// Both wall takes travel 126.387 cm in two seconds.
export const wallSpeed = 1.26387 / 2
export const wallSprint = 1.6
const { sin, cos, atan2, hypot, exp } = Math
const damp = (a, b, rate, h) => a + (b - a) * (1 - exp(-rate * h))
const angleDelta = (a) => atan2(sin(a), cos(a))

export function createMotion() {
  const p = { x: 0, y: 0, z: 0, heading: 0 }
  resetBody(p)
  return p
}

export function resetBody(p) {
  Object.assign(p, {
    vx: 0,
    vy: 0,
    vz: 0,
    speed: 0,
    gait: 0,
    lift: 0,
    pull: 0,
    turn: 0,
    scramble: 0,
    surfaceSpeed: 0,
    grounded: true,
    air: false,
    gliding: false,
    bank: 0,
    wing: 0,
    low: false,
    sliding: false,
    swim: false,
    climb: null,
    buffer: 0,
    grace: 0.085,
    launch: null,
    hang: 0,
    land: 0,
    boost: 0,
    impact: 0,
    slide: 0,
    duck: 0,
    slideTime: 0,
    slideLock: 0,
  })
}

export function canGlide(p, yaw, height) {
  if (p.swim || p.climb || p.low || p.sliding || p.y < 2) return false
  if (p.air && p.lift > 1.65) return true
  const below = (d) => p.y - Math.max(0, height(p.x + d * sin(yaw), p.z - d * cos(yaw)))
  return below(12) > 4 && below(2) > 0 && below(6) > 0.4
}

export function toggleGlider(p, yaw, height) {
  if (p.gliding) {
    p.gliding = false
    return
  }
  if (!canGlide(p, yaw, height)) return
  // Only the initial running takeoff can give lift. Reopening in a fall
  // catches the descent without letting repeated toggles gain altitude.
  p.vy = p.air ? Math.max(-6, p.vy) : 3
  p.heading = yaw
  p.vx = 10 * sin(yaw)
  p.vz = -10 * cos(yaw)
  p.speed = 10
  p.air = p.gliding = true
  p.grounded = false
  p.buffer = p.grace = 0
  p.launch = null
}

export function startSlide(p) {
  if (!p.grounded || p.scramble > 0.5 || p.sliding || p.slideLock > 0) return
  // Cancelling and re-entering a slide must not stack sprint boosts.
  p.slideLock = 0.45
  const speed = Math.min(13.5, Math.max(6.2, p.speed + 0.76))
  // A slide carries the direction of travel, even when the camera turns.
  const a = p.speed > 0.01 ? atan2(p.vx, -p.vz) : p.heading
  p.vx = sin(a) * speed
  p.vz = -cos(a) * speed
  p.speed = speed
  p.low = false
  p.sliding = true
  p.slideTime = 0
}

function drive(p, tx, tz, rate, limit, h) {
  const dx = tx - p.vx,
    dz = tz - p.vz
  const k = Math.min(1 - exp(-rate * h), (limit * h) / Math.max(1e-7, hypot(dx, dz)))
  p.vx += dx * k
  p.vz += dz * k
}

function walk(p, wx, wz, sprint, gx, gz, h) {
  const amount = hypot(wx, wz)
  // Keep facing the last handhold when the stick returns to neutral.
  const holding = amount < 0.01 && p.scramble > 0.01
  const uphill = holding
    ? gx * sin(p.heading) - gz * cos(p.heading)
    : (gx * wx + gz * wz) / Math.max(0.01, amount)
  const grip = p.sliding || p.low ? 0 : clamp((uphill - 0.72) / 0.65, 0, 1)
  p.scramble = damp(p.scramble, grip, 13, h)
  if (p.sliding) {
    p.slideTime += h
    const speed = hypot(p.vx, p.vz)
    let dir = atan2(p.vx, -p.vz)
    if (hypot(wx, wz) > 0.1) dir += clamp(angleDelta(atan2(wx, -wz) - dir), -0.94 * h, 0.94 * h)
    const grade = gx * sin(dir) - gz * cos(dir)
    const along = (gravity * grade) / (1 + grade * grade)
    const v = clamp(speed - h * (3.48 + 0.13 * speed + along), 0, 13.5)
    p.vx = v * sin(dir)
    p.vz = -v * cos(dir)
    if (v < 2.625 || p.slideTime > 3.4) p.sliding = false
  } else if (amount < 0.01) {
    const speed = hypot(p.vx, p.vz)
    // Constant rolling resistance plus speed-dependent braking.
    const friction = 5.65 + 22 * p.scramble,
      drag = 2.4
    const v = Math.max(0, (speed + friction / drag) * exp(-drag * h) - friction / drag)
    const k = speed > 0.001 ? v / speed : 0
    p.vx *= k
    p.vz *= k
  } else {
    const drag = 1 + 0.81 * Math.max(0, uphill) + 0.43 * Math.max(0, uphill - 0.6) ** 2
    const pace = ((p.low ? 1.7 : sprint ? 7.72 : 4.45) * (1 + clamp(-uphill * 0.18, 0, 0.15))) / drag
    // Project the climbing speed along the slope onto the horizontal plane.
    const descent = p.low ? 0 : clamp((-uphill - 1) / .12, 0, 1)
    const contact = Math.max(grip, descent)
    const climbPace = wallSpeed * (sprint ? wallSprint : 1) / hypot(1, uphill)
    const speed = pace + (climbPace - pace) * contact
    // Retain downhill drift on loose slopes until the climber takes hold.
    const slope = hypot(gx, gz)
    const slip = clamp((slope - 1.38) / 0.92, 0, 1) * clamp(-uphill, 0, 1) * (1 - descent)
    const drift = (slip * 4.5) / Math.max(0.01, slope)
    const traction = speed * (1 - slip)
    drive(p, wx * traction - gx * drift, wz * traction - gz * drift, 7.7 + 10 * contact, 34, h)
  }
}

function launch(p, input, env, floor) {
  const amount = hypot(input.wx, input.wz)
  const nx = input.wx / (amount || 1),
    nz = input.wz / (amount || 1)
  const rise = (d) => env.height(p.x + d * nx, p.z + d * nz) - floor
  const up = rise(1.48)
  if (amount > 0.4 && up > 0.86 && up < 2.15 && rise(0.65) > 0.42 && Math.abs(rise(1.78) - up) < 0.32) {
    p.climb = { x: p.x, z: p.z, y: floor, up, t: 0, nx, nz }
    p.vx = p.vz = p.vy = 0
  } else {
    p.vy = p.sliding ? 7.15 : input.sprint ? 7.45 : 6.65
    p.launch = p.y
    p.air = true
  }
  p.buffer = p.grace = 0
  p.low = p.sliding = false
}

function climb(p, env, h) {
  const c = p.climb
  c.t = Math.min(1, c.t + h / 0.51)
  const t = c.t
  const reach = 1.48 * t * t * (3 - 2 * t)
  p.hang = sin(Math.PI * t)
  p.y = c.y + c.up * (1 - (1 - t) ** 3) + 0.15 * p.hang
  const [x, z] = env.resolve(c.x + reach * c.nx, c.z + reach * c.nz, p.y)
  p.x = x
  p.z = z
  const ground = env.height(x, z)
  p.y = Math.max(ground, p.y)
  p.lift = p.y - ground
  if (t >= 1) {
    p.climb = null
    p.air = p.lift > 0.02
    p.hang = 0
  }
}

function vertical(p, ground, hold, h, level) {
  const deep = ground - level < (p.swim ? -0.83 : -1.04)
  if (deep && (p.swim || p.y <= level + 0.04)) {
    if (!p.swim) {
      p.vy = Math.max(-11, p.vy)
      p.low = p.sliding = p.air = p.gliding = false
      p.swim = true
      p.launch = null
      p.grace = 0
    }
    // Buoyancy and viscous drag absorb the downward velocity on entry.
    p.vy += (-53 * (p.y - level + 0.18) - 9.5 * p.vy) * h
    p.y = Math.max(ground + 0.05, p.y + p.vy * h)
    p.lift = 0
    return
  }
  if (p.swim) {
    p.swim = false
    p.vy = 0
    p.y = ground
  }
  if (!p.air && p.y - ground > 0.16) {
    p.air = true
    p.vy = 0
  }
  if (p.air) {
    if (!hold && p.launch !== null && p.vy > 0) {
      // Cut remaining upward energy when the button is released early.
      const remaining = Math.max(0.035, 0.68 - (p.y - p.launch))
      p.vy = Math.min(p.vy, Math.sqrt(2 * gravity * remaining))
      p.launch = null
    }
    if (p.gliding) {
      p.vy = damp(p.vy, -1.65 - Math.abs(p.bank) * 0.85, 2.8, h)
      p.y += h * p.vy
      if (p.y <= level) p.gliding = false
    } else {
      p.y += h * (p.vy - 0.5 * gravity * h)
      p.vy = Math.max(-32, p.vy - gravity * h)
    }
    if (p.y <= ground) {
      p.land = clamp(-p.vy / 10, 0, 1)
      const loss = 1 - 0.21 * p.land
      p.vx *= loss
      p.vz *= loss
      p.launch = null
      p.air = p.gliding = false
    }
  }
  if (!p.air) {
    p.y = ground
    p.vy = 0
  }
  p.lift = Math.max(0, p.y - ground)
}

function integrate(p, input, env, h) {
  const { wx, wz, sprint, hold } = input
  const { height, resolve } = env
  const { x, y, z, speed } = p
  const floor = height(x, z)
  p.land = Math.max(0, p.land - h * 5.5)
  p.slideLock = Math.max(0, p.slideLock - h)
  p.bank = damp(p.bank, p.gliding ? input.steer || 0 : 0, 5, h)
  p.wing = clamp(p.wing + h * (p.gliding ? 2 : -3), 0, 1)
  p.grace = p.grounded ? 0.085 : Math.max(0, p.grace - h)
  if (p.buffer > 0 && p.grace > 0 && !p.climb && !p.swim) launch(p, input, env, floor)
  p.buffer = Math.max(0, p.buffer - h)
  if (p.climb) {
    climb(p, env, h)
  } else {
    if (p.swim) {
      const pace = sprint ? 4.4 : 2.4
      drive(p, wx * pace, wz * pace, 3.6, 8, h)
    } else if (p.gliding) {
      p.heading += p.bank * h * 1.18
      const v = damp(speed, 10 + 3 * (input.forward || 0), 2.2, h)
      p.vx = sin(p.heading) * v
      p.vz = -cos(p.heading) * v
    } else if (p.air) {
      // With no stick input retain momentum. Air steering has a small
      // acceleration budget so reversing doesn't flip the velocity instantly.
      if (hypot(wx, wz) > 0.02) {
        const target = Math.max(speed, sprint ? 7.72 : 4.45)
        drive(p, wx * target, wz * target, 1.5, 5.3, h)
      }
    } else {
      const r = 0.36
      const gx = (height(x + r, z) - height(x - r, z)) / (2 * r)
      const gz = (height(x, z + r) - height(x, z - r)) / (2 * r)
      walk(p, wx, wz, sprint, gx, gz, h)
    }
    const [mx, mz] = resolve(x + p.vx * h, z + p.vz * h, p.y)
    // Remove only the blocked component, retaining tangential momentum.
    const dx = mx - x - p.vx * h,
      dz = mz - z - p.vz * h
    const dd = dx * dx + dz * dz
    if (dd > 1e-14) {
      const into = Math.min(0, (p.vx * dx + p.vz * dz) / dd)
      p.vx -= into * dx
      p.vz -= into * dz
    }
    p.x = mx
    p.z = mz
    vertical(p, height(mx, mz), hold, h, env.waterLevel?.(mx, mz) ?? 0)
  }
  p.grounded = !p.air && !p.swim && !p.climb
  if (!p.grounded) p.scramble = damp(p.scramble, 0, 22, h)
  p.speed = hypot(p.vx, p.vz)
  p.gait = Math.min(p.speed, hypot(p.x - x, p.z - z) / h)
  p.surfaceSpeed = p.grounded ? hypot(p.gait, (p.y - y) / h) : 0
  const moving = p.speed > 0.14
  const facing = moving ? atan2(p.vx, -p.vz) : hypot(wx, wz) > 0.05 ? atan2(wx, -wz) : p.heading
  const turn = p.gliding ? 0 : angleDelta(facing - p.heading)
  p.heading += turn * (1 - exp(-(p.air ? 7 : 16) * h))
  p.turn = damp(p.turn, clamp(turn, -0.86, 0.86) * clamp(p.speed / 5, 0, 1), 9, h)
  p.pull = damp(p.pull, clamp((p.speed - speed) / h, -22, 25), 10, h)
}

export function stepMotion(p, input, env, dt) {
  // Limit the displacement per collision query to about 11 cm at top speed.
  const n = Math.ceil(dt * 120)
  for (let i = 0; i < n; i++) integrate(p, input, env, dt / n)
}
