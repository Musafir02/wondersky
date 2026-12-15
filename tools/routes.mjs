import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Drive the live controller at fixed intervals and hold rendering between
// screenshots. This makes route validation independent of GPU frame rate.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/game/main.js*', async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    await route.fulfill({
      response,
      body: source.replace(/const clock\s*=/, 'window.test={game,route,hud,hiker,height,camera};const clock='),
    })
  })
  await page.addInitScript(() => {
    let next
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) => {
      if (fn.name === 'tick') next = fn
      else return raf(fn)
    }
    window.draw = () => next?.()
  })
  await page.goto('http://localhost:3000/')
  await page.waitForSelector('#hud:not([hidden])', { timeout: 60000 })
  const result = await page.evaluate(async () => {
    const { trails, biome } = await import('/game/trails.js')
    const { game, route } = test
    const { player: p } = game
    const key = (code, down = true) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    key('Space')
    for (let i = 0; i < 22; i++) game.step(0.017)
    const jump = p.lift
    const routes = trails.map(({ x, z, zone, name }, i) => {
      game.travel(i)
      key('KeyW')
      key('ShiftLeft')
      for (let j = 0; j < 2400; j++) {
        if (Math.hypot(p.x - x, p.z - z) < 3) break
        const angle = Math.atan2(x - p.x, p.z - z) - game.yaw
        key('ArrowLeft', angle < -0.02)
        key('ArrowRight', angle > 0.02)
        game.step(0.02)
      }
      game.clear()
      route.tick(p, 4)
      return { name, target: zone, actual: biome(p), collected: route.visited.has(i) }
    })
    const saved = JSON.parse(localStorage.getItem('alder.survey.1'))
    const { gorgeX, gorgeZ, bridgeZ, deck } = await import('/game/gorge-terrain.js')
    function move(code, frames) {
      key(code)
      for (let i = 0; i < frames; i++) game.step(1 / 60)
      key(code, false)
    }
    game.travel(6)
    Object.assign(p, { x: gorgeX, z: gorgeZ + 26, y: -.2, swim: true })
    move('ArrowLeft', 3)
    move('KeyW', 850)
    if (p.z > gorgeZ - 10 || !p.grounded || p.y > 3) throw Error('Cave entrance blocked')
    move('KeyS', 780)
    if (p.z < gorgeZ + 5 || !p.swim) throw Error('Could not return to plunge pool')
    game.travel(6)
    Object.assign(p, { x: gorgeX - 41, z: gorgeZ + bridgeZ, y: deck })
    move('ArrowRight', 50)
    move('KeyW', 345)
    if (p.x < gorgeX - 21 || p.y < deck - .1) throw Error('Bridge deck missing')
    move('KeyW', 150)
    if (p.y > deck - 2) throw Error('Broken span still supports player')
    // Catch the bell tower trim from its north face, then test both exits.
    for (const action of ['KeyC', 'Space']) {
      game.travel(11, [370, 259.585, Math.PI])
      key('Space')
      move('KeyW', 60)
      game.clear()
      test.hud.paint()
      if (!p.climb?.hanging || document.querySelector('#stamina').hidden) throw Error('Missed ledge')
      const { top } = p.climb
      move(action, 65)
      if (!p.grounded || (action === 'Space' ? Math.abs(p.y - top) > .01 : p.y >= top - 1))
        throw Error('Failed ledge exit ' + action)
    }
    // Orbit with the tower behind the player. The camera should retract
    // before reaching the wall and smoothly extend as the player walks away.
    game.travel(11, [370, 258.6, 0])
    game.step(1 / 60)
    game.follow()
    // The lower tower is 9.4 m wide and centered at z = 265.
    const gap = 265 - 4.7 - test.camera.position.z
    if (gap < test.camera.near || gap > .35) throw Error('Camera clipped the bell tower')
    move('KeyW', 60)
    game.follow()
    if (test.camera.position.z - p.z < 2.8) throw Error('Camera stayed retracted')
    game.travel(7)
    move('KeyW', 400)
    if (p.swim || p.x > -4 || p.y < .5) throw Error('Village bridge crossing failed')
    game.travel(0)
    Object.assign(p, { x: 23, z: 65, y: -.18, swim: true })
    move('KeyW', 455)
    if (!p.swim || p.z > 50) throw Error('Cannot swim under the village bridge')
    game.travel(8)
    move('KeyW', 1900)
    if (p.x > -299 || p.y < 53) throw Error('Highlands gate blocked')
    const { aqueduct, aqueductHeight } = await import('/game/regions.js')
    function start(x, y, z) {
      game.travel(8)
      Object.assign(p, { x, y, z })
    }
    function walkTo(code, axis, target) {
      const sign = Math.sign(target - p[axis])
      key(code)
      for (let i = 0; i < 2400 && (target - p[axis]) * sign > 0; i++) {
        game.step(1 / 60)
        if (Math.abs(p.z - aqueduct.z) < 1 && p.x >= aqueduct.junction && p.x <= aqueduct.end &&
            Math.abs(p.y - aqueductHeight(p.x)) > .28) throw Error('Lost the bridge at ' + p.x)
      }
      key(code, false)
      if (Math.abs(p[axis] - target) > .2) throw Error('Blocked at ' + [p.x, p.y, p.z] + ' going to ' + target)
      for (let i = 0; i < 28; i++) game.step(1 / 60)
    }
    start(-12, 2, 80)
    key('ShiftLeft')
    move('KeyS', 95)
    game.clear()
    if (p.x < -9.2 || p.x > -8.55) throw Error('Fence failed to stop sprinting player')
    start(-5, 1, 80)
    move('KeyW', 110)
    if (p.x > -7.8 || p.x < -8.3) throw Error('Fence failed from the river side')
    game.travel(7)
    move('KeyD', 65)
    if (p.z < 54.2 || p.z > 54.6 || p.y < 6) throw Error('Village bridge rail was passable')
    start(-278, 54, -32)
    move('KeyW', 135)
    if (p.x < -281 || p.x > -280) throw Error('Fort wall was passable')
    start(-282, 66, -32)
    p.air = true
    for (let i = 0; i < 120; i++) game.step(1 / 60)
    if (!p.grounded || p.y < 59) throw Error('Fell through the top of the fort wall')
    start(-279, 64, -24)
    Object.assign(p, { air: true, gliding: true, vx: -9 })
    move('KeyW', 27)
    if (p.x < -280.6) throw Error('Glided through the upper gate')
    start(-249.25, 38.74, -24)
    move('KeyD', 90)
    if (p.z < -25.7 || p.z > -25) throw Error('Stone post was passable')
    start(-200, 5, -38)
    move('KeyD', 210)
    if (p.z > -51 || p.y > 10) throw Error('Aqueduct arch blocked')
    const model = test.hiker.avatar.getObjectByName('Mixamo')
    function stridePose(frame) {
      game.step(1 / 60)
      test.hiker.pose({ ...p, speed: p.gait }, frame / 60, 1 / 60)
      return model.userData.motion
    }
    for (const heading of [-Math.PI / 2, Math.PI / 2]) {
      game.travel(8, [-142, aqueduct.z, heading])
      key('KeyW')
      for (let i = 0; i < 90; i++) {
        const motion = stridePose(i)
        if (!p.grounded || motion.startsWith('Climbing')) throw Error('Wrong stair motion at ' + p.x)
      }
      if ((p.x + 142) * Math.sign(heading) < 3) throw Error('Stair movement blocked')
    }
    const probes = ['Left', 'Right'].flatMap(side =>
      ['Leg', 'Foot', 'Hand', 'ToeBase'].map(name => model.getObjectByName('mixamorig' + side + name)))
    const point = model.position.clone()
    const pads = ['HandMiddle3', 'ToeBase'].map(name =>
      ['Left', 'Right'].map(side => model.getObjectByName('mixamorig' + side + name)))
    function nearestPad(pair) {
      return Math.min(...pair.map(bone => {
        bone.getWorldPosition(point)
        return point.y - test.height(point.x, point.z)
      }))
    }
    for (const [z, heading, frames, expected] of [
      [-32.5, Math.PI, 80, 'Climbing Up Wall'],
      [-30, 0, 24, 'Climbing Down Wall'],
    ]) {
      game.travel(8, [-229, z, heading])
      key('KeyW')
      let climbing = 0, supported = 0
      for (let i = 0; i < frames; i++) {
        if (stridePose(i) !== expected) continue
        climbing++
        let closest = Infinity
        for (const bone of probes) {
          bone.getWorldPosition(point)
          closest = Math.min(closest, point.y - test.height(point.x, point.z))
        }
        if (closest < -.02 || closest > .55) throw Error(expected + ' rock clearance ' + closest)
        if (climbing > 6 && pads.every(pair => nearestPad(pair) < .24)) supported++
      }
      if (climbing < frames / 2) throw Error('Missing ' + expected)
      if (supported < (climbing - 6) * .7) throw Error(expected + ' lost hand or foot contact too often')
    }
    game.travel(8)
    walkTo('KeyW', 'x', aqueduct.junction)
    walkTo('KeyD', 'z', aqueduct.z)
    walkTo('KeyS', 'x', aqueduct.end + 2)
    walkTo('KeyW', 'x', aqueduct.junction)
    walkTo('KeyA', 'z', -24)
    walkTo('KeyW', 'x', -295)
    // Surveying each trailhead separately misses a broken connection between them.
    // Check the real takeoff slope, glide range and recovery in the elevated lake.
    const { launch, lake, descent } = await import('/game/alpine.js')
    const launchEast = () => {
      game.travel(4, [launch[0], launch[1], Math.PI / 2])
      key('KeyG')
      key('KeyG', false)
      if (!p.gliding) throw Error('Icefall launch unavailable')
    }
    launchEast()
    for (let j = 0; j < 1800; j++) game.step(1 / 60)
    if (!p.grounded || Math.hypot(p.x - descent[0][0], p.z - descent[0][1]) > 8)
      throw Error('Straight glide missed the landing meadow')
    launchEast()
    for (let j = 0; j < 650; j++) game.step(1 / 60)
    key('KeyG')
    key('KeyG', false)
    for (let j = 0; j < 240; j++) game.step(1 / 60)
    if (!p.swim || Math.abs(p.y - lake.level + .18) > .05) throw Error('Lake entry failed')
    key('KeyW')
    for (let j = 0; j < 5200 && p.x < descent[0][0] - 2; j++) game.step(1 / 60)
    game.clear()
    if (!p.grounded || p.x < descent[0][0] - 3) throw Error('Cannot swim to the cabin')
    // Walk the entire east loop, including both bridges, without travelling
    // between flags. Steer using the same inputs as a keyboard player.
    const { eastLegs, trestle, causeway } = await import('/game/blackpine.js')
    route.restart()
    document.querySelector('#map').click()
    document.querySelector('#blackpine').click()
    let ticks = 0, swam = false
    function stride() {
      game.step(1/60)
      ticks++
      swam ||= p.swim
      const found = route.tick(p, ticks/60)
      if (found) test.hud.announce(found)
      if (ticks%6 === 0) test.hud.paint()
      for (const {start, end, z, y} of [trestle,causeway]) {
        if (p.x > start+1 && p.x < end-1 && Math.abs(p.z-z)<2 && Math.abs(p.y-y)>.18)
          throw Error('Uneven crossing at ' + [p.x,p.y,p.z])
      }
    }
    for (const path of eastLegs) {
      for (const [x,z] of path.slice(1)) {
        key('ShiftLeft')
        for (let j=0; Math.hypot(x-p.x,z-p.z)>1.85; j++) {
          if (j>2400) throw Error('Blackpine loop blocked at ' + [p.x,p.y,p.z])
          const bearing = Math.atan2(x-p.x,p.z-z)-game.yaw
          const delta = Math.atan2(Math.sin(bearing), Math.cos(bearing))
          key('ArrowLeft', delta < -.016)
          key('ArrowRight', delta > .016)
          key('KeyW', Math.abs(delta) < .45)
          stride()
        }
        game.clear()
        for (let j=0; j<46; j++) stride()
      }
    }
    if (!swam || !route.visited.has(10) || !route.visited.has(11) || test.hud.hiking ||
        !document.querySelector('#toast').textContent.includes('Blackpine loop complete'))
      throw Error('Incomplete Blackpine loop')
    route.restart()
    game.travel(0)
    key('KeyD')
    for (let i = 0; i < 1400 && !p.swim; i++) game.step(0.02)
    game.clear()
    return { jump, routes, saved, swim: p.swim }
  })
  console.table(result.routes)
  assert.ok(result.jump > 0.75 && result.swim)
  assert.ok(result.routes.every((r) => r.target === r.actual && r.collected))
  assert.deepEqual(result.saved, { visited: result.routes.map((_, i) => i), active: -1 })
  for (let i = 0; i < result.routes.length; i++) {
    await page.evaluate((i) => {
      document.querySelector('#map').click()
      document.querySelectorAll('#locations button')[i].click()
      document.querySelector('#travel').click()
      draw()
    }, i)
    await page.screenshot({ path: `checks/game/entry-${i + 1}.jpg`, quality: 91, timeout: 60000 })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
