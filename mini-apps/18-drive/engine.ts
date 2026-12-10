// Metres, seconds, kilograms. No DOM or test-only state: the same functions power the game and QA.
export type Mode = 'parking' | 'drift'
export type Vec = { x: number; y: number }
export type Pose = Vec & { angle: number }
export type Obstacle = Pose & { id: string; width: number; length: number; kind: 'wall' | 'car' | 'cone' | 'island'; color?: string }
export type Target = Pose & { width: number; length: number; reverse: boolean }
export type Level = {
  id: string; mode: Mode; name: string; description: string; tip: string; spawn: Pose
  target?: Target; obstacles: Obstacle[]; route?: Vec[]; trackWidth?: number; gates?: Vec[]
}
export type Input = { throttle: number; brake: number; steer: number; handbrake: boolean }
export type Car = Pose & { vx: number; vy: number; yaw: number; steering: number; gear: 1 | -1 }
export type Game = {
  level: Level; car: Car; elapsed: number; started: boolean; status: 'ready' | 'running' | 'complete'
  collisions: number; score: number; combo: number; comboTime: number; drifting: boolean; slip: number
  parkedFor: number; accuracy: number; reverseDistance: number; nextGate: number; finishSide: number
  contacts: Set<string>; hitAt: Record<string, number>; hitFlash: number; distance: number
}

export const WORLD = { width: 28, height: 34 }
// The collision footprint includes the visible wheels and mirrors in drawCar.
export const CAR = { width: 2.16, length: 4.25, wheelbase: 2.65, mass: 1220, engineForce: 6400 }
export const FIXED_STEP = 1 / 120
export const EMPTY_INPUT: Input = { throttle: 0, brake: 0, steer: 0, handbrake: false }
const TAU = Math.PI * 2
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
export const angleDifference = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
export const forward = (angle: number): Vec => ({ x: Math.sin(angle), y: -Math.cos(angle) })
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y

function rectangle(pose: Pose, width: number, length: number): Vec[] {
  const f = forward(pose.angle), r = { x: Math.cos(pose.angle), y: Math.sin(pose.angle) }
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({
    x: pose.x + r.x * x * width / 2 + f.x * y * length / 2,
    y: pose.y + r.y * x * width / 2 + f.y * y * length / 2,
  }))
}
export const vehicleCorners = (car: Pose) => rectangle(car, CAR.width, CAR.length)
export function obstacleCorners(obstacle: Obstacle): Vec[] {
  return obstacle.kind === 'cone'
    ? Array.from({ length: 10 }, (_, i) => ({ x: obstacle.x + Math.cos(i / 10 * TAU) * .38, y: obstacle.y + Math.sin(i / 10 * TAU) * .38 }))
    : rectangle(obstacle, obstacle.width, obstacle.length)
}

// SAT uses the complete oriented vehicle footprint; corners cannot pass through parked cars.
export function collisionManifold(a: Vec[], b: Vec[]): { normal: Vec; depth: number } | null {
  let depth = Infinity, normal = { x: 0, y: 0 }
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i], q = polygon[(i + 1) % polygon.length]
      const edge = { x: q.x - p.x, y: q.y - p.y }, length = Math.hypot(edge.x, edge.y)
      const axis = { x: -edge.y / length, y: edge.x / length }
      const pa = a.map(point => dot(point, axis)), pb = b.map(point => dot(point, axis))
      const overlap = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb))
      if (overlap <= 0) return null
      if (overlap < depth) { depth = overlap; normal = axis }
    }
  }
  const center = (polygon: Vec[]) => polygon.reduce((sum, p) => ({ x: sum.x + p.x / polygon.length, y: sum.y + p.y / polygon.length }), { x: 0, y: 0 })
  const ca = center(a), cb = center(b)
  if (dot({ x: ca.x - cb.x, y: ca.y - cb.y }, normal) < 0) normal = { x: -normal.x, y: -normal.y }
  return { normal, depth }
}

const walls = (): Obstacle[] => [
  { id: 'west-wall', x: .4, y: 17, angle: 0, width: .8, length: 34, kind: 'wall' },
  { id: 'east-wall', x: 27.6, y: 17, angle: 0, width: .8, length: 34, kind: 'wall' },
  { id: 'north-wall', x: 14, y: .4, angle: 0, width: 28, length: .8, kind: 'wall' },
  { id: 'south-wall', x: 14, y: 33.6, angle: 0, width: 28, length: .8, kind: 'wall' },
]
const parked = (id: string, x: number, y: number, angle = 0, color = '#657477'): Obstacle => ({ id, x, y, angle, color, width: CAR.width, length: CAR.length, kind: 'car' })
const cone = (id: string, x: number, y: number): Obstacle => ({ id, x, y, angle: 0, width: .76, length: .76, kind: 'cone' })
function smoothLoop(anchors: Vec[]): Vec[] {
  const out: Vec[] = []
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[(i - 1 + anchors.length) % anchors.length], b = anchors[i], c = anchors[(i + 1) % anchors.length], d = anchors[(i + 2) % anchors.length]
    for (let j = 0; j < 16; j++) {
      const t = j / 16, t2 = t * t, t3 = t2 * t
      const spline = (key: 'x' | 'y') => .5 * (2 * b[key] + (-a[key] + c[key]) * t + (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t2 + (-a[key] + 3 * b[key] - 3 * c[key] + d[key]) * t3)
      out.push({ x: spline('x'), y: spline('y') })
    }
  }
  return out
}
const oval = Array.from({ length: 128 }, (_, i) => {
  const t = Math.PI / 2 - i / 128 * TAU
  return { x: 14 + 8.6 * Math.cos(t), y: 17 + 10.5 * Math.sin(t) }
})
const dock = smoothLoop([{ x: 8, y: 27 }, { x: 19, y: 27 }, { x: 23, y: 22 }, { x: 20.4, y: 16 }, { x: 22, y: 9 }, { x: 16, y: 5.4 }, { x: 6.5, y: 8 }, { x: 4.7, y: 18 }])
const gates = (route: Vec[]) => [route[0], route[Math.floor(route.length / 4)], route[Math.floor(route.length / 2)], route[Math.floor(route.length * .75)]]
const startPose = (route: Vec[]): Pose => ({ ...route[0], angle: Math.atan2(route[1].x - route[0].x, -(route[1].y - route[0].y)) })

export const LEVELS: Level[] = [
  { id: 'quay', mode: 'parking', name: 'У причала', description: 'Остановитесь в отмеченном месте.', tip: 'Въезжайте прямо. Отпустите газ заранее и удерживайте тормоз, пока машина не остановится.', spawn: { x: 20.5, y: 26, angle: 0 },
    target: { x: 20.5, y: 8, angle: 0, width: 3.6, length: 6.3, reverse: false },
    obstacles: [...walls(), parked('silver', 5.2, 8), parked('slate', 9.3, 8, 0, '#485a65'), parked('red', 13.4, 8, 0, '#9d6a53'), parked('bottom-car', 6, 27, Math.PI / 2), cone('entry-a', 15, 18), cone('entry-b', 25.3, 18), cone('corner', 3, 17)] },
  { id: 'reverse', mode: 'parking', name: 'Задним ходом', description: 'Включите R и сдайте назад в бокс.', tip: 'D: вперёд, R: назад. Переключайте передачу после остановки. Нос машины должен смотреть вниз.', spawn: { x: 12, y: 25, angle: Math.PI },
    target: { x: 12, y: 8.5, angle: Math.PI, width: 3.2, length: 5.9, reverse: true },
    obstacles: [...walls(), parked('left-car', 8.4, 8.5, Math.PI, '#9d6a53'), parked('right-car', 15.6, 8.5, Math.PI, '#536978'), parked('far-car', 22.4, 9), cone('reverse-a', 6, 18), cone('reverse-b', 19, 18), cone('rear-edge', 12, 3.8)] },
  { id: 'pocket', mode: 'parking', name: 'Тесный карман', description: 'Припаркуйтесь между машинами задним ходом.', tip: 'Проедьте вперёд вдоль кармана. Включите R, поверните вправо и затем выровняйте машину влево.', spawn: { x: 18.5, y: 10, angle: 0 },
    target: { x: 23, y: 17, angle: 0, width: 3.2, length: 5.8, reverse: true },
    obstacles: [...walls(), parked('front-car', 23, 10.8, 0, '#596c79'), parked('back-car', 23, 23.2, 0, '#9d6a53'), parked('parked-west', 5.5, 13), parked('west-2', 5.5, 23, Math.PI), cone('pocket-entry', 11, 5), cone('pocket-exit', 16, 30)] },
  { id: 'loop', mode: 'drift', name: 'Ночной круг', description: 'Собирайте очки в заносе. Круг или 45 секунд.', tip: 'Наберите скорость, поверните и коротко нажмите ручник. Ловите занос рулём. Двигайтесь по стрелкам.', spawn: startPose(oval), route: oval, trackWidth: 6.6, gates: gates(oval),
    obstacles: [...walls(), { id: 'island', kind: 'island', x: 14, y: 17, width: 8, length: 12, angle: 0 }, cone('loop-a', 2.9, 15), cone('loop-b', 25.1, 19), cone('loop-c', 16, 3.6)] },
  { id: 'dock', mode: 'drift', name: 'Грузовой двор', description: 'Свяжите повороты в один занос. До 45 секунд.', tip: 'У этой трассы меняется радиус. Отпускайте ручник после входа в поворот и корректируйте угол рулём.', spawn: startPose(dock), route: dock, trackWidth: 6.2, gates: gates(dock),
    obstacles: [...walls(), { id: 'container', kind: 'island', x: 12.5, y: 16.5, width: 7, length: 10.5, angle: -.1 }, parked('dock-car', 25, 29, Math.PI / 2), cone('dock-a', 24.2, 14), cone('dock-b', 3, 26), cone('dock-c', 14, 2)] },
]

export function createGame(id: string): Game {
  const level = LEVELS.find(item => item.id === id) ?? LEVELS[0]
  return { level, car: { ...level.spawn, vx: 0, vy: 0, yaw: 0, steering: 0, gear: 1 }, elapsed: 0, started: false, status: 'ready', collisions: 0, score: 0, combo: 1, comboTime: 0, drifting: false, slip: 0, parkedFor: 0, accuracy: 0, reverseDistance: 0, nextGate: 1, finishSide: 0, contacts: new Set(), hitAt: {}, hitFlash: 0, distance: 0 }
}

export function parkingAssessment(car: Car, target: Target, reverseDistance = 0) {
  const f = forward(target.angle), right = { x: Math.cos(target.angle), y: Math.sin(target.angle) }
  const inside = vehicleCorners(car).every(p => Math.abs(dot({ x: p.x - target.x, y: p.y - target.y }, right)) <= target.width / 2 && Math.abs(dot({ x: p.x - target.x, y: p.y - target.y }, f)) <= target.length / 2)
  const angle = Math.abs(angleDifference(car.angle, target.angle))
  const aligned = angle < Math.PI / 15
  const stopped = Math.hypot(car.vx, car.vy) < .16 && Math.abs(car.yaw) < .09
  const reversed = !target.reverse || (reverseDistance >= 2 && car.gear === -1)
  const lateral = Math.abs(dot({ x: car.x - target.x, y: car.y - target.y }, right))
  const longitudinal = Math.abs(dot({ x: car.x - target.x, y: car.y - target.y }, f))
  const accuracy = Math.round(clamp(100 - lateral * 20 - longitudinal * 8 - angle * 90, 0, 100))
  return { inside, aligned, stopped, reversed, valid: inside && aligned && stopped && reversed, accuracy }
}

export function routeLocation(point: Vec, route: Vec[]) {
  let best = { distance: Infinity, tangent: { x: 0, y: 0 } }
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[(i + 1) % route.length], dx = b.x - a.x, dy = b.y - a.y
    const length2 = dx * dx + dy * dy
    const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length2, 0, 1)
    const dist = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
    if (dist < best.distance) best = { distance: dist, tangent: { x: dx / Math.sqrt(length2), y: dy / Math.sqrt(length2) } }
  }
  return best
}

export function driftEligible(car: Car, level: Level) {
  const speed = Math.hypot(car.vx, car.vy), f = forward(car.angle)
  const longitudinal = car.vx * f.x + car.vy * f.y
  const lateral = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle)
  const slip = Math.abs(Math.atan2(lateral, Math.max(.01, longitudinal)))
  const route = level.route ? routeLocation(car, level.route) : { distance: Infinity, tangent: { x: 0, y: 0 } }
  const direction = speed ? (car.vx * route.tangent.x + car.vy * route.tangent.y) / speed : 0
  return { valid: speed > 3.2 && longitudinal > 1.5 && slip > .20 && slip < 1.13 && direction > .35 && route.distance < (level.trackWidth ?? 0) / 2 - .2, slip }
}

export function switchGear(game: Game) {
  if (game.level.mode !== 'parking' || Math.hypot(game.car.vx, game.car.vy) > .45 || game.status === 'complete') return false
  game.car.gear = game.car.gear === 1 ? -1 : 1
  return true
}

export function stepGame(game: Game, input: Input, delta: number) {
  if (game.status === 'complete') return
  const dt = clamp(delta, 0, .05), car = game.car, drift = game.level.mode === 'drift'
  if (!dt) return
  if (input.throttle > .01 || Math.hypot(car.vx, car.vy) > .05) { game.started = true; game.status = 'running' }
  if (game.started) game.elapsed += dt
  game.hitFlash = Math.max(0, game.hitFlash - dt)
  let f = forward(car.angle), right = { x: Math.cos(car.angle), y: Math.sin(car.angle) }
  let longitudinal = car.vx * f.x + car.vy * f.y
  const speed = Math.hypot(car.vx, car.vy), lateral = car.vx * right.x + car.vy * right.y
  const maxSteer = .65 / (1 + Math.abs(longitudinal) * .055)
  const steeringTarget = clamp(input.steer, -1, 1) * maxSteer
  car.steering += (steeringTarget - car.steering) * Math.min(1, dt * 16)
  const handbrake = drift && input.handbrake
  const maxSpeed = drift ? 15 : car.gear === -1 ? 4.5 : 6.5
  const power = CAR.engineForce / CAR.mass * clamp(input.throttle, 0, 1) * car.gear * Math.max(0, 1 - Math.abs(longitudinal) / maxSpeed)
  const drag = longitudinal * (.15 + .009 * speed * speed)
  const brake = (clamp(input.brake, 0, 1) * 10 + (handbrake ? 2.4 : 0)) * Math.sign(longitudinal)
  const braking = Math.abs(longitudinal) < Math.abs(brake * dt) ? -longitudinal / dt : -brake
  const acceleration = power - drag + braking
  const grip = drift ? handbrake ? .72 : 3.8 : 11
  const tireAcceleration = clamp(-lateral * grip, handbrake ? -3 : -10, handbrake ? 3 : 10)
  car.vx += (f.x * acceleration + right.x * tireAcceleration) * dt
  car.vy += (f.y * acceleration + right.y * tireAcceleration) * dt
  if (input.throttle < .01 && speed < .07) { car.vx = 0; car.vy = 0 }
  longitudinal = car.vx * f.x + car.vy * f.y
  const yawTarget = clamp(longitudinal / CAR.wheelbase * Math.tan(car.steering) * (handbrake ? 1.28 : 1), -1.65, 1.65)
  car.yaw += (yawTarget - car.yaw) * Math.min(1, dt * (drift ? 7 : 14))
  car.angle = angleDifference(car.angle + car.yaw * dt, 0)
  car.x += car.vx * dt; car.y += car.vy * dt
  game.distance += Math.hypot(car.vx, car.vy) * dt
  if (longitudinal < -.2) game.reverseDistance += -longitudinal * dt

  const contacts = new Set<string>()
  for (let iteration = 0; iteration < 3; iteration++) {
    for (const obstacle of game.level.obstacles) {
      const manifold = collisionManifold(vehicleCorners(car), obstacleCorners(obstacle))
      if (!manifold) continue
      contacts.add(obstacle.id)
      const normalSpeed = car.vx * manifold.normal.x + car.vy * manifold.normal.y
      if (!game.contacts.has(obstacle.id) && game.elapsed - (game.hitAt[obstacle.id] ?? -100) > .6 && Math.abs(normalSpeed) > .2) {
        game.collisions++; game.hitAt[obstacle.id] = game.elapsed; game.hitFlash = .28
        game.combo = 1; game.comboTime = 0
      }
      car.x += manifold.normal.x * (manifold.depth + .001)
      car.y += manifold.normal.y * (manifold.depth + .001)
      if (normalSpeed < 0) {
        car.vx -= manifold.normal.x * normalSpeed * 1.12
        car.vy -= manifold.normal.y * normalSpeed * 1.12
        car.vx *= .72; car.vy *= .72; car.yaw *= .3
      }
    }
  }
  game.contacts = contacts
  f = forward(car.angle); right = { x: Math.cos(car.angle), y: Math.sin(car.angle) }
  game.slip = Math.atan2(car.vx * right.x + car.vy * right.y, Math.max(.01, car.vx * f.x + car.vy * f.y))
  if (game.level.target) {
    const assessment = parkingAssessment(car, game.level.target, game.reverseDistance)
    game.accuracy = assessment.accuracy
    game.parkedFor = assessment.valid ? game.parkedFor + dt : 0
    if (game.parkedFor >= .85) { game.status = 'complete'; car.vx = 0; car.vy = 0; car.yaw = 0 }
  }
  if (drift) {
    const eligibility = driftEligible(car, game.level)
    game.drifting = eligibility.valid && contacts.size === 0 && game.hitFlash === 0
    if (game.drifting) {
      game.comboTime += dt; game.combo = Math.min(5, 1 + game.comboTime * .22)
      game.score += Math.hypot(car.vx, car.vy) * eligibility.slip * 18 * game.combo * dt
    } else {
      game.comboTime = Math.max(0, game.comboTime - dt * 2)
      game.combo = Math.min(5, 1 + game.comboTime * .22)
    }
    const checkpoints = game.level.gates
    if (checkpoints) {
      if (game.nextGate < checkpoints.length && distance(car, checkpoints[game.nextGate]) < 4.2) game.nextGate++
      const tangent = forward(game.level.spawn.angle), start = checkpoints[0]
      const side = (car.x - start.x) * tangent.x + (car.y - start.y) * tangent.y
      if (game.nextGate >= checkpoints.length && distance(car, start) < 4 && game.finishSide < 0 && side >= 0) game.status = 'complete'
      game.finishSide = side
    }
    if (game.elapsed >= 45) { game.elapsed = 45; game.status = 'complete' }
  }
}

export type RecordEntry = { mode: Mode; score: number; seconds: number; collisions: number; accuracy: number }
export type Records = Record<string, RecordEntry>
export function validateRecords(raw: unknown): Records {
  if (typeof raw !== 'object' || raw === null || !('version' in raw) || raw.version !== 1 || !('levels' in raw) || typeof raw.levels !== 'object' || raw.levels === null) return {}
  const result: Records = {}
  for (const level of LEVELS) {
    const value: unknown = (raw.levels as Record<string, unknown>)[level.id]
    if (typeof value !== 'object' || value === null) continue
    const item = value as Record<string, unknown>
    const bounded = (key: string, max: number) => typeof item[key] === 'number' && Number.isFinite(item[key]) && (item[key] as number) >= 0 && (item[key] as number) <= max
    if (item.mode !== level.mode || !bounded('score', 1_000_000) || !bounded('seconds', level.mode === 'drift' ? 45.1 : 7200) || !bounded('collisions', 10000) || !Number.isInteger(item.collisions) || !bounded('accuracy', 100)) continue
    result[level.id] = item as RecordEntry
  }
  return result
}
export function betterRecord(next: RecordEntry, previous?: RecordEntry): boolean {
  if (!previous) return true
  if (next.mode === 'drift') return next.score > previous.score
  return next.collisions < previous.collisions || (next.collisions === previous.collisions && (next.accuracy > previous.accuracy || (next.accuracy === previous.accuracy && next.seconds < previous.seconds)))
}
