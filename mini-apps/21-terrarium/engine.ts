import { angleDifference, clamp, smooth, GROUND, GECKO_MOUTH, TURN_CENTER_ALONG, foodClearance, localPoint, mouthPosition, openGround, planRoute, findReachablePose, findBestReachablePose, safePose, type Point, type Pose, type RoutePose } from './navigation'
export { GROUND, GECKO_MOUTH, GECKO_FOOTPRINT, TURN_CENTER_ALONG, footprintBounds, foodClearance, mouthPosition, safePose } from './navigation'

export type Behavior = 'rest' | 'wander' | 'notice' | 'orient' | 'stalk' | 'crouch' | 'strike' | 'swallow' | 'settle'
type Food = Point & { age: number }
const HOME = { x: -.02, z: .055 }
const approach = (value: number, target: number, amount: number) => value + clamp(target - value, -amount, amount)
const pointDistance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
function strikeLength(food: Point, pose: Pose) { return clamp(pointDistance(food, pose) - GECKO_MOUTH - .003, .008, .030) }
function strikePathSafe(food: Point, pose: Pose) {
  const length = strikeLength(food, pose)
  for (let i = 1; i <= 8; i++) {
    const point = localPoint(pose, length * i / 8)
    if (!safePose(point.x, point.z, pose.heading)) return false
  }
  return true
}
function feedRegion(food: Point) {
  const column = food.x < -.07 ? 0 : food.x > .07 ? 2 : 1
  return (food.z < 0 ? 0 : 3) + column
}

export class Terrarium {
  time = 0
  x = HOME.x
  z = HOME.z
  heading = 0
  speed = 0
  angularVelocity = 0
  distance = 0
  walking = false
  lookYaw = 0
  behavior: Behavior = 'rest'
  phaseAge = 0
  night = false
  wet = 0
  eaten = 0
  feeds = 0
  lastBiteDistance = Number.POSITIVE_INFINITY
  lastBiteAge = 0
  food: Food | null = null
  heldPrey: Food | null = null
  private route: RoutePose[] = []
  private goal: Pose | null = null
  private restDuration = 4.8
  private randomSeed = 713
  private readonly initialSeed: number
  private strikeStart: Point = HOME
  private strikeLength = 0
  private blocked = 0
  private followStall = 0
  private followDistance = Infinity
  private foodSites: Point[] = []
  constructor(seed = Math.floor(Math.random() * 0x1_0000_0000)) {
    this.initialSeed = seed >>> 0
    this.randomSeed = this.initialSeed
  }
  get feeding() { return Boolean(this.food || this.heldPrey || this.behavior === 'swallow') }
  get pose(): Pose { return { x: this.x, z: this.z, heading: this.heading } }
  private random() { this.randomSeed = (Math.imul(this.randomSeed, 1664525) + 1013904223) >>> 0; return this.randomSeed / 4294967296 }
  private enter(behavior: Behavior) { this.behavior = behavior; this.phaseAge = 0 }
  reset() {
    this.time = 0; this.x = HOME.x; this.z = HOME.z; this.heading = 0; this.speed = 0; this.angularVelocity = 0; this.distance = 0; this.walking = false; this.lookYaw = 0
    this.wet = 0; this.food = null; this.heldPrey = null; this.eaten = 0; this.feeds = 0; this.lastBiteDistance = Infinity; this.lastBiteAge = 0
    this.route = []; this.goal = null; this.restDuration = 4.8; this.randomSeed = this.initialSeed; this.blocked = 0; this.followStall = 0; this.followDistance = Infinity; this.foodSites = []; this.enter('rest')
  }
  feed() {
    if (this.feeding) return false
    const mouth = mouthPosition(this.x, this.z, this.heading)
    // Balance randomized sites across six broad floor regions. Reuse one
    // bounded reachability traversal for every candidate so feed() has a fixed
    // search ceiling even when several sampled routes are unreachable.
    const regions = Array.from({ length: 6 }, (_, index) => index)
    for (let i = regions.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [regions[i], regions[j]] = [regions[j], regions[i]] }
    const visitsByRegion = Array.from({ length: 6 }, (_, region) => this.foodSites.filter(site => feedRegion(site) === region).length)
    regions.sort((a, b) => visitsByRegion[a] - visitsByRegion[b])
    const priority = new Map(regions.map((region, index) => [region, index]))
    const chosen = findBestReachablePose(this.pose, goal => {
      const food = localPoint(goal, GECKO_MOUTH + .023)
      if (!openGround(food.x, food.z, .014) || foodClearance(food, this.x, this.z, this.heading) < .009 || pointDistance(food, mouth) < .035) return null
      // Keep a small separation from recent sites without making the late
      // cycle impossible in narrow corner pockets.
      if (this.foodSites.some(site => pointDistance(site, food) < .022) || !strikePathSafe(food, goal)) return null
      const rank = priority.get(feedRegion(food)) ?? regions.length
      const distanceReward = Math.min(.12, pointDistance(food, mouth) * .25)
      return rank + this.random() * .7 - distanceReward
    }, 260, .42)
    if (!chosen) return false
    const food = localPoint(chosen.goal, GECKO_MOUTH + .023)
    this.food = { ...food, age: 0 }; this.goal = chosen.goal; this.route = chosen.route; this.followStall = 0; this.followDistance = Infinity; this.foodSites.push(food); if (this.foodSites.length > 6) this.foodSites.shift()
    this.feeds++; this.blocked = 0; this.enter('notice'); return true
  }
  mist() { this.wet = 1 }
  step(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const count = Math.ceil(Math.min(dt, .25) / (1 / 90)), delta = Math.min(dt, .25) / count
    for (let i = 0; i < count; i++) this.advance(delta)
  }
  private move(dt: number, desiredSpeed: number, desiredHeading: number) {
    const oldX = this.x, oldZ = this.z, oldHeading = this.heading
    const center = localPoint(this.pose, TURN_CENTER_ALONG)
    const difference = angleDifference(desiredHeading, this.heading)
    const desiredTurn = clamp(difference * 3.8, -.9, .9)
    const oldSpeed = this.speed, oldAngularVelocity = this.angularVelocity
    const nextAngularVelocity = approach(oldAngularVelocity, desiredTurn, dt * 3.5)
    const nextHeading = this.heading + nextAngularVelocity * dt
    const targetSpeed = desiredSpeed * Math.max(0, Math.cos(difference))
    const sameDirection = oldSpeed === 0 || Math.sign(oldSpeed) === Math.sign(targetSpeed)
    const accelerating = sameDirection && Math.abs(targetSpeed) > Math.abs(oldSpeed)
    const nextSpeed = approach(oldSpeed, targetSpeed, dt * (accelerating ? .045 : .085))
    const nextCenter = { x: center.x + Math.cos(nextHeading) * nextSpeed * dt, z: center.z - Math.sin(nextHeading) * nextSpeed * dt }
    const nextRoot = localPoint({ ...nextCenter, heading: nextHeading }, -TURN_CENTER_ALONG)
    const nextX = nextRoot.x, nextZ = nextRoot.z
    if (safePose(nextX, nextZ, nextHeading)) {
      this.x = nextX; this.z = nextZ; this.heading = nextHeading; this.speed = nextSpeed; this.angularVelocity = nextAngularVelocity; this.blocked = 0
    } else {
      // A blocked forward step may still permit a careful centre turn in place.
      const pivotRoot = localPoint({ ...center, heading: nextHeading }, -TURN_CENTER_ALONG)
      if (safePose(pivotRoot.x, pivotRoot.z, nextHeading)) { this.x = pivotRoot.x; this.z = pivotRoot.z; this.heading = nextHeading }
      // A blocked footstep is not an instantaneous stop. Preserve the physical
      // deceleration curve so the renderer cannot read a collision as a snap.
      this.speed = approach(oldSpeed, 0, dt * .085)
      this.angularVelocity = approach(oldAngularVelocity, 0, dt * 3.5)
      this.blocked += dt
    }
    const travelled = Math.hypot(this.x - oldX, this.z - oldZ)
    this.distance += travelled; this.walking = travelled > 1e-7 || Math.abs(angleDifference(this.heading, oldHeading)) > .00005
  }
  private follow(dt: number, pace: number) {
    const target = this.route[0]
    if (!target) { this.move(dt, 0, this.goal?.heading ?? this.heading); return this.speed < .0001 && Math.abs(this.angularVelocity) < .035 && Math.abs(angleDifference(this.goal?.heading ?? this.heading, this.heading)) < .015 }
    const dx = target.x - this.x, dz = target.z - this.z, distance = Math.hypot(dx, dz)
    if (distance + .00008 < this.followDistance) { this.followDistance = distance; this.followStall = 0 }
    else this.followStall += dt
    // Keep the final node until the body is actually aligned. The old .20 rad
    // threshold dropped the route while a safe final pose still needed a turn,
    // leaving the gecko staring at prey forever with an empty route.
    if (distance < .0045 && Math.abs(angleDifference(target.heading, this.heading)) < .06) { this.route.shift(); return false }
    // Route directions describe the exact primitive used by the planner. Track
    // each short primitive in sequence so reverse and in-place turns do not
    // oscillate between a waypoint bearing and its planned body heading.
    const direction = target.direction
    const angularGap = Math.abs(angleDifference(target.heading, this.heading))
    const turnOnly = direction === 0 || angularGap > .42
    const commandedSpeed = turnOnly ? 0 : direction * pace * clamp(distance / .009, .35, 1)
    this.move(dt, commandedSpeed, target.heading)
    if (this.followStall > .38 && this.goal) {
      const refreshed = planRoute(this.pose, this.goal, 1800)
      this.route = refreshed ?? []
      this.followStall = 0
      this.followDistance = Infinity
    }
    if (this.blocked > .22 && this.goal) {
      // Replan before the animal has visibly stalled. The old .7s threshold
      // let a blocked tail sit in place long enough to look like a softlock.
      const refreshed = planRoute(this.pose, this.goal, 1800)
      this.route = refreshed ?? []
      this.blocked = 0
    }
    return false
  }
  private chooseWalk() {
    for (let attempt = 0; attempt < 14; attempt++) {
      const heading = this.heading + (this.random() - .5) * 2.2, reach = .045 + this.random() * .070
      const goal = { ...localPoint({ ...this.pose, heading }, reach), heading }
      if (!safePose(goal.x, goal.z, goal.heading)) continue
      const route = planRoute(this.pose, goal, 1300)
      if (route?.length) { this.goal = goal; this.route = route; this.followStall = 0; this.followDistance = Infinity; this.blocked = 0; this.enter('wander'); return }
    }
    // Search outward from cramped rests for a reachable, visibly displaced pose.
    const relocation = findReachablePose(this.pose, (goal, route) => Math.hypot(goal.x - this.x, goal.z - this.z) >= .035 && route.length > 2, 3200)
    if (relocation) { this.goal = relocation.goal; this.route = relocation.route; this.followStall = 0; this.followDistance = Infinity; this.blocked = 0; this.enter('wander'); return }
    // A cramped resting position calls for a stepped turn before another short walk.
    for (const turn of [.65, -.65, 1.3, -1.3, Math.PI]) {
      const goal = { ...this.pose, heading: this.heading + turn }, route = planRoute(this.pose, goal, 1800)
      if (route?.length) { this.goal = goal; this.route = route; this.followStall = 0; this.followDistance = Infinity; this.enter('wander'); return }
    }
    this.restDuration = 3 + this.random() * 3; this.enter('rest')
  }
  private advance(dt: number) {
    this.time += dt; this.phaseAge += dt; this.wet = Math.max(0, this.wet - dt / 12); this.walking = false
    if (this.food) this.food.age += dt
    if (this.heldPrey) this.heldPrey.age += dt
    const attention = this.food ? clamp(angleDifference(Math.atan2(-(this.food.z - this.z), this.food.x - this.x), this.heading), -.5, .5) :
      this.behavior === 'rest' ? Math.sin(this.phaseAge * .65) * .16 * smooth(this.phaseAge) : 0
    this.lookYaw += (attention - this.lookYaw) * (1 - Math.exp(-dt * 5))
    if (this.behavior === 'rest') {
      this.move(dt, 0, this.heading)
      if (this.phaseAge > this.restDuration) this.chooseWalk()
    } else if (this.behavior === 'wander') {
      if (this.follow(dt, .018) || this.phaseAge > 12) { this.restDuration = 3.5 + this.random() * 4; this.enter('settle') }
    } else if (this.behavior === 'notice') {
      this.move(dt, 0, this.heading)
      if (this.phaseAge > .65) this.enter('orient')
    } else if (this.behavior === 'orient' || this.behavior === 'stalk') {
      if (this.phaseAge > .35 && this.behavior === 'orient') this.enter('stalk')
      const finished = this.follow(dt, .025)
      if (finished && this.food) {
        const mouth = mouthPosition(this.x, this.z, this.heading), gap = Math.hypot(this.food.x - mouth.x, this.food.z - mouth.z)
        if (gap > .035) {
          const heading = Math.atan2(-(this.food.z - this.z), this.food.x - this.x)
          this.goal = { ...localPoint({ ...this.food, heading }, -(GECKO_MOUTH + .022)), heading }; this.route = planRoute(this.pose, this.goal) ?? []
        } else this.enter('crouch')
      } else if (this.food && this.phaseAge > 9) {
        // A route can become geometrically valid but dynamically stale after
        // several centre turns. Rebuild the final approach instead of leaving
        // the prey age and stalk phase running forever.
        const heading = Math.atan2(-(this.food.z - this.z), this.food.x - this.x)
        const goal = { ...localPoint({ ...this.food, heading }, -(GECKO_MOUTH + .022)), heading }
        const route = planRoute(this.pose, goal, 2200)
        if (route) { this.goal = goal; this.route = route; this.followStall = 0; this.followDistance = Infinity }
        this.phaseAge = 0
      }
    } else if (this.behavior === 'crouch') {
      this.move(dt, 0, this.goal?.heading ?? this.heading)
      if (this.phaseAge > .55 && this.food) {
        this.strikeStart = { x: this.x, z: this.z }
        this.strikeLength = strikeLength(this.food, this.pose)
        this.enter('strike')
      }
    } else if (this.behavior === 'strike') {
      const progress = smooth(this.phaseAge / .20), target = localPoint({ ...this.strikeStart, heading: this.heading }, this.strikeLength * progress)
      if (safePose(target.x, target.z, this.heading)) {
        const travelled = Math.hypot(target.x - this.x, target.z - this.z); this.distance += travelled; this.x = target.x; this.z = target.z
      }
      if (this.food) {
        const mouth = mouthPosition(this.x, this.z, this.heading), gap = Math.hypot(this.food.x - mouth.x, this.food.z - mouth.z)
        if (gap <= .009 && this.food.age > 1.5) {
          this.lastBiteDistance = gap; this.lastBiteAge = this.food.age; this.heldPrey = { ...this.food, age: 0 }; this.food = null
        }
      }
      if (this.phaseAge > .24) this.enter(this.heldPrey ? 'swallow' : 'stalk')
    } else if (this.behavior === 'swallow') {
      this.speed = 0; this.angularVelocity = 0
      if (this.phaseAge > 1.65) { this.heldPrey = null; this.eaten++; this.restDuration = 5 + this.random() * 4; this.enter('settle') }
    } else if (this.behavior === 'settle') {
      this.move(dt, 0, this.heading)
      if (this.phaseAge > .7) this.enter('rest')
    }
  }
}
