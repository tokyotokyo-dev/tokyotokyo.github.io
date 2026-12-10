import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(resolve(here, '../../../base/package.json'))
const ts = require('typescript')
const compiled = ts.transpileModule(readFileSync(resolve(here, '../engine.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const engine = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const { createGame, stepGame, switchGear, FIXED_STEP, LEVELS, CAR, EMPTY_INPUT, vehicleCorners, collisionManifold, obstacleCorners, parkingAssessment, driftEligible, forward, validateRecords, betterRecord } = engine
const cases = []
function test(name, run) { run(); cases.push(name) }
const simulate = (game, seconds, input = EMPTY_INPUT) => { for (let t = 0; t < seconds - 1e-7; t += FIXED_STEP) stepGame(game, input, FIXED_STEP) }
const speed = game => Math.hypot(game.car.vx, game.car.vy)
const gas = { ...EMPTY_INPUT, throttle: 1 }

test('Engine force / mass accelerates; no input settles; braking stops without reversing', () => {
  assert.ok(CAR.mass > 1000 && CAR.engineForce > 5000)
  const game = createGame('quay'); simulate(game, 1.2, gas)
  assert.ok(speed(game) > 3 && game.car.y < 24)
  const before = speed(game); simulate(game, .5); assert.ok(speed(game) < before)
  simulate(game, 1.2, { ...EMPTY_INPUT, brake: 1 }); assert.ok(speed(game) < .01)
  assert.equal(game.collisions, 0)
})
test('R reverses the car; moving gear changes are rejected', () => {
  const game = createGame('reverse'); assert.equal(switchGear(game), true)
  simulate(game, 1, gas); assert.ok(game.car.y < 24 && game.reverseDistance > 1)
  assert.equal(switchGear(game), false)
  simulate(game, 1, { ...EMPTY_INPUT, brake: 1 }); assert.equal(switchGear(game), true)
})
test('Steering turns only with motion; speed reduces steering lock; reverse reverses yaw', () => {
  const rest = createGame('quay'); simulate(rest, 1, { ...EMPTY_INPUT, steer: 1 }); assert.equal(rest.car.angle, 0)
  const moving = createGame('quay'); simulate(moving, 1.3, { ...gas, steer: 1 }); assert.ok(moving.car.angle > .2 && moving.car.x > 20.6)
  const fast = createGame('loop'); fast.car.vx = 10; fast.car.vy = 0; simulate(fast, .2, { ...EMPTY_INPUT, steer: 1 })
  assert.ok(Math.abs(fast.car.steering) < Math.abs(rest.car.steering))
  const reverse = createGame('quay'); switchGear(reverse); simulate(reverse, 1, { ...gas, steer: 1 }); assert.ok(reverse.car.angle < -.1)
})
test('Lateral tire grip removes side velocity; handbrake preserves controlled slip', () => {
  const grip = createGame('loop'), loose = createGame('loop')
  for (const game of [grip, loose]) { game.car.angle = 0; game.car.vx = 2; game.car.vy = -5; game.car.x = 7; game.car.y = 24 }
  simulate(grip, .3); simulate(loose, .3, { ...EMPTY_INPUT, handbrake: true })
  assert.ok(Math.abs(loose.car.vx) > Math.abs(grip.car.vx) + .6)
})
test('Full OBB contacts detect walls, cones and other cars; persistent pushing counts once', () => {
  const game = createGame('quay'); game.car.x = 4; game.car.y = 17; game.car.angle = -Math.PI / 2; game.car.vx = -4
  simulate(game, 2, gas); assert.equal(game.collisions, 1); assert.ok(game.car.x > 2.8)
  const other = LEVELS[0].obstacles.find(o => o.kind === 'car')
  assert.ok(collisionManifold(vehicleCorners({ ...other, x: other.x + 1.5 }), obstacleCorners(other)))
  const cone = LEVELS[0].obstacles.find(o => o.kind === 'cone')
  assert.ok(collisionManifold(vehicleCorners({ ...cone, angle: .3 }), obstacleCorners(cone)))
})
test('Parking requires the entire oriented footprint, aligned nose and a settled car', () => {
  const target = LEVELS[0].target, car = { ...createGame('quay').car, ...target }
  assert.equal(parkingAssessment(car, target).valid, true)
  assert.equal(parkingAssessment({ ...car, x: target.x + 1 }, target).inside, false)
  assert.equal(parkingAssessment({ ...car, angle: .18 }, target).valid, true)
  assert.equal(parkingAssessment({ ...car, angle: .23 }, target).aligned, false)
  assert.equal(parkingAssessment({ ...car, angle: Math.PI }, target).aligned, false)
  assert.equal(parkingAssessment({ ...car, vy: -.3 }, target).stopped, false)
  const right = { x: Math.cos(target.angle), y: Math.sin(target.angle) }
  const edgeOffset = target.width / 2 - CAR.width / 2 - .01
  assert.equal(parkingAssessment({ ...car, x: target.x + right.x * edgeOffset, y: target.y + right.y * edgeOffset }, target).inside, true)
  assert.equal(parkingAssessment({ ...car, x: target.x + right.x * (edgeOffset + .02), y: target.y + right.y * (edgeOffset + .02) }, target).inside, false)
  const diagonal = { ...target, angle: .65 }
  assert.equal(parkingAssessment({ ...car, angle: .65 }, diagonal).valid, true)
  const reverse = LEVELS[1].target, reverseCar = { ...car, ...reverse, gear: -1 }
  assert.equal(parkingAssessment(reverseCar, reverse, 0).valid, false)
  assert.equal(parkingAssessment(reverseCar, reverse, 2.1).valid, true)
})
test('First two parking tasks can be completed with throttle, brake and the correct gear', () => {
  for (const id of ['quay', 'reverse']) {
    const game = createGame(id)
    if (id === 'reverse') switchGear(game)
    for (let i = 0; i < 120 * 30 && game.status !== 'complete'; i++) {
      const remaining = game.car.y - game.level.target.y
      const desired = Math.min(4, Math.sqrt(Math.max(0, remaining - .03) * 7))
      const current = speed(game)
      stepGame(game, { ...EMPTY_INPUT, throttle: Number(current < desired - .08), brake: Number(current > desired + .02 || remaining < .04) }, FIXED_STEP)
    }
    assert.equal(game.status, 'complete', id); assert.equal(game.collisions, 0); assert.ok(game.accuracy >= 95)
  }
})
test('Reverse entry is actually reachable and settles inside the authored bay', () => {
  const game = createGame('reverse'); assert.equal(switchGear(game), true)
  for (let i = 0; i < 120 * 30 && game.status !== 'complete'; i++) {
    const remaining = game.car.y - game.level.target.y
    const desired = Math.min(3.2, Math.sqrt(Math.max(0, remaining - .04) * 6))
    const current = speed(game)
    stepGame(game, { ...EMPTY_INPUT, throttle: Number(current < desired - .06), brake: Number(current > desired + .02 || remaining < .05) }, FIXED_STEP)
  }
  assert.equal(game.status, 'complete')
  assert.equal(game.collisions, 0)
  assert.ok(game.accuracy >= 95)
})
test('Parking completion holds for 0.85 seconds; moving / half-in / wrong-way fails', () => {
  const game = createGame('quay'); Object.assign(game.car, game.level.target)
  simulate(game, .5); assert.notEqual(game.status, 'complete'); simulate(game, .4); assert.equal(game.status, 'complete')
  const wrong = createGame('quay'); Object.assign(wrong.car, wrong.level.target, { angle: Math.PI }); simulate(wrong, 2); assert.notEqual(wrong.status, 'complete')
})
test('Tight parallel pocket is solvable with a real reverse S-turn and no collisions', () => {
  const game = createGame('pocket'); switchGear(game)
  let stage = 1
  for (let i = 0; i < 2400 && game.status !== 'complete'; i++) {
    if (game.car.angle < -1.1 && stage === 1) stage = 2
    if (game.car.angle > -.02 && stage === 2) stage = 3
    const remaining = 16.6 - game.car.y
    const desired = stage === 3 ? Math.min(1.6, Math.sqrt(Math.max(0, remaining) * 6)) : 1.6
    stepGame(game, {
      ...EMPTY_INPUT,
      steer: stage === 1 ? 1 : stage === 2 ? -1 : Math.max(-1, Math.min(1, game.car.angle * 3)),
      throttle: Number(speed(game) < desired - .05),
      brake: Number(speed(game) > desired + .05 || (stage === 3 && remaining < .06)),
    }, FIXED_STEP)
  }
  assert.equal(game.status, 'complete'); assert.equal(game.collisions, 0); assert.ok(game.accuracy >= 85)
  assert.equal(parkingAssessment(game.car, game.level.target, game.reverseDistance).valid, true)
  assert.ok(game.reverseDistance > 5)
})
test('All five levels have collision-free spawn and accessible oriented targets', () => {
  for (const level of LEVELS) {
    assert.ok(!level.obstacles.some(o => collisionManifold(vehicleCorners(level.spawn), obstacleCorners(o))), `${level.id} spawn`)
    if (level.target) {
      assert.ok(!level.obstacles.some(o => collisionManifold(vehicleCorners(level.target), obstacleCorners(o))), `${level.id} target`)
      assert.ok(level.target.width >= CAR.width + .8, `${level.id}: bay leaves a usable side margin`)
      assert.ok(level.target.length >= CAR.length + 1.2, `${level.id}: bay leaves a usable end margin`)
    }
    for (const obstacle of level.obstacles.filter(item => item.kind === 'car')) {
      assert.equal(obstacle.width, CAR.width, `${level.id}/${obstacle.id}: visible parked-car width matches collision width`)
      assert.equal(obstacle.length, CAR.length, `${level.id}/${obstacle.id}: visible parked-car length matches collision length`)
    }
  }
})
test('Drift scores moving angled slip in the route direction; stationary, reverse, off-road and spins score zero', () => {
  const game = createGame('loop'); game.car.angle -= .4; game.car.vx = 6
  assert.equal(driftEligible(game.car, game.level).valid, true)
  stepGame(game, gas, FIXED_STEP); assert.ok(game.score > 0)
  assert.equal(driftEligible({ ...game.car, vx: 0, vy: 0 }, game.level).valid, false)
  assert.equal(driftEligible({ ...game.car, vx: -6, vy: 0 }, game.level).valid, false)
  assert.equal(driftEligible({ ...game.car, x: 14, y: 17 }, game.level).valid, false)
  assert.equal(driftEligible({ ...game.car, angle: 0, vx: 6, vy: 0 }, game.level).valid, false)
})
test('Collision resets drift combo and never removes earned points', () => {
  const game = createGame('loop'); game.car.x = 4; game.car.y = 17; game.car.angle = -Math.PI / 2; game.car.vx = -5; game.combo = 4; game.comboTime = 13; game.score = 100
  simulate(game, .5, gas); assert.equal(game.collisions, 1); assert.equal(game.combo, 1); assert.equal(game.score, 100)
})
test('Drift completes after 45 seconds or a forward finish crossing after all gates', () => {
  const timed = createGame('loop'); simulate(timed, 46, gas); assert.equal(timed.status, 'complete'); assert.equal(timed.elapsed, 45)
  const crossing = createGame('loop'), f = forward(crossing.car.angle)
  crossing.nextGate = 4; crossing.finishSide = -.03
  crossing.car.x -= f.x * .015; crossing.car.y -= f.y * .015; crossing.car.vx = f.x * 5; crossing.car.vy = f.y * 5
  stepGame(crossing, gas, FIXED_STEP); assert.equal(crossing.status, 'complete')
  const shortcut = createGame('loop'); shortcut.finishSide = -.03; shortcut.car.vx = 5
  stepGame(shortcut, gas, FIXED_STEP); assert.notEqual(shortcut.status, 'complete')
})
test('Large frame deltas are capped; reset creates clean independent state', () => {
  const a = createGame('quay'), b = createGame('quay'); stepGame(a, gas, 8); stepGame(b, gas, .05)
  assert.equal(a.car.y, b.car.y); assert.ok(a.elapsed <= .05)
  const clean = createGame('quay'); assert.equal(clean.elapsed, 0); assert.equal(clean.collisions, 0); assert.equal(clean.score, 0); assert.equal(clean.car.gear, 1)
})
test('Local records reject malformed / nonfinite / out-of-range / wrong-mode data', () => {
  assert.deepEqual(validateRecords(null), {}); assert.deepEqual(validateRecords({ version: 2, levels: {} }), {})
  const record = { mode: 'parking', score: 0, seconds: 5, collisions: 0, accuracy: 95 }
  assert.ok(validateRecords({ version: 1, levels: { quay: record } }).quay)
  for (const invalid of [{ seconds: NaN }, { collisions: -1 }, { collisions: 1.5 }, { accuracy: 101 }, { mode: 'drift' }]) assert.deepEqual(validateRecords({ version: 1, levels: { quay: { ...record, ...invalid } } }), {})
  assert.ok(betterRecord({ ...record, accuracy: 97 }, record)); assert.equal(betterRecord({ ...record, collisions: 1, accuracy: 100 }, record), false)
})
writeFileSync(resolve(here, 'physics-results.json'), JSON.stringify({ passed: cases.length, cases }, null, 2))
console.log(`Night Drive physics: ${cases.length}/${cases.length} passed`)
export { cases }
