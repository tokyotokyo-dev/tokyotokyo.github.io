import { HARD_SCAPE, SPECIES_IDS, STOCK, TANK, WOOD_SEGMENTS, type SpeciesId } from './habitat'

export type { SpeciesId } from './habitat'

export type FishBehavior = 'cruise' | 'forage' | 'pause' | 'flee'

export type Fish = {
  id: string
  species: SpeciesId
  school: string
  x: number
  y: number
  z: number
  /** Normalized tank coordinates travelled per second. Y increases down the screen. */
  vx: number
  vy: number
  vz: number
  /** Physical swimming speed in metres per second. */
  speed: number
  speedTarget: number
  /** Heading is yaw: zero points along +X and positive turns toward glTF -Z. */
  heading: number
  pitch: number
  roll: number
  /** Yaw turn rate in radians per second; consumed by fish-animation.ts. */
  angularVelocity: number
  pitchVelocity: number
  rollVelocity: number
  size: number
  phase: number
  /** Normalized front-to-back tank depth, retained for renderer compatibility. */
  depth: number
  strokePhase: number
  behavior: FishBehavior
  behaviorTime: number
  targetFoodId: number | null
  fear: number
  scareX: number
  scareY: number
  scareZ: number
  roamHeading: number
  wanderTime: number
  stuckTime: number
}

export type Food = {
  id: number
  x: number
  y: number
  z: number
  age: number
  wobble: number
  radius: number
  sinkSpeed: number
  settled: boolean
  settledFor: number
}

export type Bubble = { x: number; y: number; z: number; r: number; phase: number }
export type Ripple = { x: number; y: number; age: number }
export type BiteRecord = {
  fishId: string
  foodId: number
  species: SpeciesId
  mouthDistance: number
  contactRadius: number
  bodyCenterDistance: number
  foodY: number
  foodSettled: boolean
}

export type FishSpeciesConfig = {
  label: string
  bodyLength: number
  /** Spine-axis half length; rounded caps bring the collision envelope to ±bodyLength/2. */
  capsuleHalfLength: number
  /** Conservative radial envelope around the body and spread pectoral/dorsal fins. */
  capsuleRadius: number
  mouthOffset: number
  mouthRadius: number
  minSpeed: number
  cruiseSpeed: number
  maxSpeed: number
  acceleration: number
  turnRate: number
  pitchRate: number
  schoolStrength: number
  /** Normalized screen-down Y interval. */
  depthBand: readonly [number, number]
  schoolSize: number
  strokeHz: readonly [number, number]
}

/** Physical and behavioural values shared by the simulation and fish renderer. */
export const SPECIES_CONFIG: Record<SpeciesId, FishSpeciesConfig> = {
  neon: {
    label: 'neon tetra', bodyLength: .042, capsuleHalfLength: .0130, capsuleRadius: .0080,
    mouthOffset: .02100, mouthRadius: .0018, minSpeed: .006, cruiseSpeed: .049, maxSpeed: .082,
    acceleration: .105, turnRate: 2.0, pitchRate: 1.15, schoolStrength: .31,
    depthBand: [.31, .65], schoolSize: 4, strokeHz: [3.2, 8.8],
  },
  rasbora: {
    label: 'harlequin rasbora', bodyLength: .045, capsuleHalfLength: .0135, capsuleRadius: .0090,
    mouthOffset: .02250, mouthRadius: .0020, minSpeed: .005, cruiseSpeed: .043, maxSpeed: .073,
    acceleration: .082, turnRate: 1.55, pitchRate: .95, schoolStrength: .24,
    depthBand: [.25, .58], schoolSize: 3, strokeHz: [2.7, 7.2],
  },
  gourami: {
    label: 'honey gourami', bodyLength: .065, capsuleHalfLength: .0195, capsuleRadius: .0130,
    mouthOffset: .03250, mouthRadius: .0024, minSpeed: .003, cruiseSpeed: .024, maxSpeed: .043,
    acceleration: .047, turnRate: 1.05, pitchRate: .68, schoolStrength: .08,
    depthBand: [.14, .43], schoolSize: 2, strokeHz: [1.5, 4.1],
  },
  cory: {
    label: 'corydoras', bodyLength: .052, capsuleHalfLength: .0160, capsuleRadius: .0100,
    mouthOffset: .02600, mouthRadius: .0022, minSpeed: .003, cruiseSpeed: .030, maxSpeed: .053,
    acceleration: .064, turnRate: 1.35, pitchRate: .82, schoolStrength: .13,
    depthBand: [.77, .902], schoolSize: 2, strokeHz: [1.8, 5.1],
  },
}

// Kept as a lightweight display hint for the old scene module while the new
// renderer consumes the physical habitat contract directly.
export const rocks = HARD_SCAPE.map(rock => ({
  x: .5 + rock.x / TANK.width,
  y: 1 - rock.y / TANK.height,
  rx: rock.rx / TANK.width,
  ry: rock.ry / TANK.height,
}))

const TAU = Math.PI * 2
const MAX_STEP = 1 / 120
const MAX_FRAME_DT = .25
const FOOD_PER_FEED = 18
const MAX_FOOD = 90
const MAX_FOOD_AGE = 60
const MAX_BUBBLES = 160
const MAX_RIPPLES = 16
const WORLD_HALF_X = TANK.width / 2
const WORLD_HALF_Z = TANK.depth / 2
const FLOOR_Y = TANK.substrate
const SURFACE_Y = TANK.surface
const WOOD = WOOD_SEGMENTS.map(segment => ({
  a: { x: segment.a[0], y: segment.a[1], z: segment.a[2] },
  b: { x: segment.b[0], y: segment.b[1], z: segment.b[2] },
  radius: segment.radius,
}))

type Vec3 = { x: number; y: number; z: number }
type FishPose = { position: Vec3; heading: number; pitch: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))
const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback
const approach = (value: number, target: number, amount: number) => value < target ? Math.min(value + amount, target) : Math.max(value - amount, target)
const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const smooth01 = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t) }

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ value >>> 15, value | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}

function toWorld(x: number, y: number, z: number): Vec3 {
  return { x: (x - .5) * TANK.width, y: (1 - y) * TANK.height, z: (z - .5) * TANK.depth }
}

function toNormalized(position: Vec3): Vec3 {
  return { x: .5 + position.x / TANK.width, y: 1 - position.y / TANK.height, z: .5 + position.z / TANK.depth }
}

function forward(heading: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch)
  // Three.js applies a positive Y yaw to +X toward -Z.
  return { x: Math.cos(heading) * cp, y: Math.sin(pitch), z: -Math.sin(heading) * cp }
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function dot(a: Vec3, b: Vec3) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function pointSegmentDistance(point: Vec3, a: Vec3, b: Vec3) {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const lengthSquared = dot(ab, ab)
  const t = lengthSquared > 1e-12 ? clamp(dot({ x: point.x - a.x, y: point.y - a.y, z: point.z - a.z }, ab) / lengthSquared, 0, 1) : 0
  return distance(point, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t })
}

function axisSamples(position: Vec3, direction: Vec3, halfLength: number): Vec3[] {
  return Array.from({ length: 11 }, (_, index) => {
    const factor = -1 + 2 * index / 10
    return {
      x: position.x + direction.x * halfLength * factor,
      y: position.y + direction.y * halfLength * factor,
      z: position.z + direction.z * halfLength * factor,
    }
  })
}

function fishDimensions(fish: Pick<Fish, 'species' | 'size'>) {
  const config = SPECIES_CONFIG[fish.species]
  return {
    halfLength: config.capsuleHalfLength * fish.size,
    radius: config.capsuleRadius * fish.size,
  }
}

function poseIsClear(fish: Pick<Fish, 'species' | 'size'>, pose: FishPose) {
  const { halfLength, radius } = fishDimensions(fish)
  const direction = forward(pose.heading, pose.pitch)
  const samples = axisSamples(pose.position, direction, halfLength)
  const xExtent = Math.abs(direction.x) * halfLength + radius
  const yExtent = Math.abs(direction.y) * halfLength + radius
  const zExtent = Math.abs(direction.z) * halfLength + radius
  if (pose.position.x - xExtent < -WORLD_HALF_X || pose.position.x + xExtent > WORLD_HALF_X) return false
  if (pose.position.y - yExtent < FLOOR_Y || pose.position.y + yExtent > SURFACE_Y) return false
  if (pose.position.z - zExtent < -WORLD_HALF_Z || pose.position.z + zExtent > WORLD_HALF_Z) return false

  for (const rock of HARD_SCAPE) {
    const rx = rock.rx + radius, ry = rock.ry + radius, rz = rock.rz + radius
    for (const point of samples) {
      const q = ((point.x - rock.x) / rx) ** 2 + ((point.y - rock.y) / ry) ** 2 + ((point.z - rock.z) / rz) ** 2
      if (q < 1.002) return false
    }
  }
  for (const branch of WOOD) {
    for (const point of samples) {
      if (pointSegmentDistance(point, branch.a, branch.b) < radius + branch.radius + .0003) return false
    }
  }
  return true
}

function bandFor(species: SpeciesId) {
  return SPECIES_CONFIG[species].depthBand
}

function initialGroupPoint(species: SpeciesId, group: number, member: number, random: () => number): Vec3 {
  const centers: Record<SpeciesId, readonly { x: number; z: number }[]> = {
    neon: [{ x: .26, z: .32 }, { x: .70, z: .69 }],
    rasbora: [{ x: .32, z: .70 }, { x: .73, z: .29 }],
    gourami: [{ x: .36, z: .34 }, { x: .68, z: .68 }],
    cory: [{ x: .31, z: .33 }, { x: .69, z: .72 }],
  }
  const center = centers[species][group % centers[species].length]
  const band = bandFor(species)
  const lane = member % 4
  const x = center.x + (lane % 2 ? 1 : -1) * (.026 + random() * .015) + (member >= 4 ? .025 : 0)
  const z = center.z + (lane < 2 ? -1 : 1) * (.023 + random() * .015)
  const y = band[0] + (band[1] - band[0]) * (.32 + random() * .36) + (member % 2 ? .014 : -.014)
  return { x: clamp(x, .10, .90), y: clamp(y, band[0] + .012, band[1] - .012), z: clamp(z, .10, .90) }
}

function makeFish(index: number, species: SpeciesId, group: number, member: number, random: () => number): Fish {
  const point = initialGroupPoint(species, group, member, random)
  const size = .9 + random() * .2
  const heading = random() * TAU
  const fish: Fish = {
    id: `fish-${String(index + 1).padStart(2, '0')}`,
    species,
    school: `${species}-${group + 1}`,
    x: point.x, y: point.y, z: point.z,
    vx: 0, vy: 0, vz: 0,
    speed: 0, speedTarget: 0,
    heading, pitch: 0, roll: 0,
    angularVelocity: 0, pitchVelocity: 0, rollVelocity: 0,
    size,
    phase: random() * TAU,
    depth: point.z,
    strokePhase: random() * TAU,
    behavior: 'cruise',
    behaviorTime: 0,
    targetFoodId: null,
    fear: 0,
    scareX: 0, scareY: 0, scareZ: 0,
    roamHeading: heading,
    wanderTime: .7 + random() * 2.2,
    stuckTime: 0,
  }
  const pose = { position: toWorld(fish.x, fish.y, fish.z), heading, pitch: 0 }
  if (!poseIsClear(fish, pose)) {
    const band = bandFor(species)
    let found = false
    for (let attempt = 0; attempt < 80 && !found; attempt++) {
      fish.x = .09 + random() * .82
      fish.y = band[0] + .04 + random() * Math.max(.02, band[1] - band[0] - .08)
      fish.z = .09 + random() * .82
      found = poseIsClear(fish, { position: toWorld(fish.x, fish.y, fish.z), heading, pitch: 0 })
    }
    if (!found) { fish.x = .50; fish.y = (band[0] + band[1]) * .5; fish.z = .5 }
  }
  return fish
}

function eligibleFood(fish: Fish, food: Food) {
  // Species favour their own vertical zone, but can follow a flake as it falls.
  if (fish.species === 'gourami') return food.y < .88
  if (fish.species === 'cory') return food.settled || food.y > .72
  return food.y < .91
}

function mouthPosition(fish: Fish): Vec3 {
  const direction = forward(fish.heading, fish.pitch)
  const offset = SPECIES_CONFIG[fish.species].mouthOffset * fish.size
  const center = toWorld(fish.x, fish.y, fish.z)
  return { x: center.x + direction.x * offset, y: center.y + direction.y * offset, z: center.z + direction.z * offset }
}

function foodPosition(food: Food) {
  return toWorld(food.x, food.y, food.z)
}

function findTargets(fish: Fish[], food: Food[]) {
  const claims = new Set<number>()
  const targets = new Map<string, Food>()
  const byId = new Map(food.map(flake => [flake.id, flake]))
  // Reserve nearby flakes for slower swimmers first. This gives surface
  // gouramis time to intercept food before the faster schooling species clear it.
  const swimmers = [...fish].sort((a, b) => SPECIES_CONFIG[a.species].cruiseSpeed - SPECIES_CONFIG[b.species].cruiseSpeed || a.id.localeCompare(b.id))
  for (const swimmer of swimmers) {
    const current = swimmer.targetFoodId === null ? undefined : byId.get(swimmer.targetFoodId)
    if (current && eligibleFood(swimmer, current) && !claims.has(current.id)) {
      claims.add(current.id)
      targets.set(swimmer.id, current)
    } else swimmer.targetFoodId = null
  }
  for (const swimmer of swimmers) {
    if (targets.has(swimmer.id)) continue
    const mouth = mouthPosition(swimmer)
    let closest: Food | undefined
    let best = .54
    for (const flake of food) {
      if (claims.has(flake.id) || !eligibleFood(swimmer, flake)) continue
      const d = distance(mouth, foodPosition(flake))
      if (d < best) { closest = flake; best = d }
    }
    if (closest) { claims.add(closest.id); targets.set(swimmer.id, closest); swimmer.targetFoodId = closest.id }
  }
  return targets
}

function addVector(a: Vec3, b: Vec3, amount = 1): Vec3 {
  return { x: a.x + b.x * amount, y: a.y + b.y * amount, z: a.z + b.z * amount }
}

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(vector.x, vector.y, vector.z)
  return length > 1e-9 ? { x: vector.x / length, y: vector.y / length, z: vector.z / length } : { x: 0, y: 0, z: 0 }
}

function escapeVector(position: Vec3, radius: number): Vec3 {
  const escape: Vec3 = { x: 0, y: 0, z: 0 }
  const margin = .085
  const bounds = [
    { value: position.x - (-WORLD_HALF_X), safe: radius + .006, axis: { x: 1, y: 0, z: 0 } },
    { value: WORLD_HALF_X - position.x, safe: radius + .006, axis: { x: -1, y: 0, z: 0 } },
    { value: position.y - FLOOR_Y, safe: radius + .006, axis: { x: 0, y: 1, z: 0 } },
    { value: SURFACE_Y - position.y, safe: radius + .006, axis: { x: 0, y: -1, z: 0 } },
    { value: position.z - (-WORLD_HALF_Z), safe: radius + .006, axis: { x: 0, y: 0, z: 1 } },
    { value: WORLD_HALF_Z - position.z, safe: radius + .006, axis: { x: 0, y: 0, z: -1 } },
  ]
  for (const bound of bounds) {
    const urgency = smooth01((margin + bound.safe - bound.value) / margin)
    if (urgency > 0) Object.assign(escape, addVector(escape, bound.axis, urgency * 1.6))
  }
  for (const rock of HARD_SCAPE) {
    const dx = position.x - rock.x, dy = position.y - rock.y, dz = position.z - rock.z
    const rx = rock.rx + radius + .018, ry = rock.ry + radius + .018, rz = rock.rz + radius + .018
    const q = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rz) ** 2)
    if (q < 1.25) {
      const out = normalize({ x: dx / (rx * rx), y: dy / (ry * ry), z: dz / (rz * rz) })
      Object.assign(escape, addVector(escape, out, clamp((1.25 - q) * 1.6, 0, 1.7)))
    }
  }
  for (const branch of WOOD) {
    const closest = (() => {
      const ab = { x: branch.b.x - branch.a.x, y: branch.b.y - branch.a.y, z: branch.b.z - branch.a.z }
      const lengthSquared = dot(ab, ab)
      const t = lengthSquared > 1e-12 ? clamp(dot({ x: position.x - branch.a.x, y: position.y - branch.a.y, z: position.z - branch.a.z }, ab) / lengthSquared, 0, 1) : 0
      return { x: branch.a.x + ab.x * t, y: branch.a.y + ab.y * t, z: branch.a.z + ab.z * t }
    })()
    const delta = { x: position.x - closest.x, y: position.y - closest.y, z: position.z - closest.z }
    const d = Math.hypot(delta.x, delta.y, delta.z), safe = radius + branch.radius + .025
    if (d < safe && d > 1e-8) Object.assign(escape, addVector(escape, normalize(delta), clamp((safe - d) / safe, 0, 1.5)))
  }
  return escape
}

export class Aquarium {
  fish: Fish[] = []
  food: Food[] = []
  bubbles: Bubble[] = []
  ripples: Ripple[] = []
  eaten = 0
  eatenBySpecies: Record<SpeciesId, number> = { neon: 0, rasbora: 0, gourami: 0, cory: 0 }
  lastBite: BiteRecord | null = null
  time = 0
  light = 1
  panic = 0
  fed = 0
  private random: () => number = Math.random
  private nextFoodId = 1
  private readonly initialSeed?: number

  constructor(seed?: number) {
    this.initialSeed = seed
    this.reset()
  }

  reset(seed: number | undefined = this.initialSeed) {
    this.random = seed === undefined ? Math.random : mulberry32(seed)
    this.time = 0
    this.light = 1
    this.fish = []
    this.food = []
    this.bubbles = []
    this.ripples = []
    this.eaten = 0
    this.eatenBySpecies = { neon: 0, rasbora: 0, gourami: 0, cory: 0 }
    this.lastBite = null
    this.fed = 0
    this.panic = 0
    this.nextFoodId = 1

    let index = 0
    for (const species of SPECIES_IDS) {
      const count = STOCK[species]
      const schoolSize = SPECIES_CONFIG[species].schoolSize
      for (let memberIndex = 0; memberIndex < count; memberIndex++) {
        const group = Math.floor(memberIndex / schoolSize)
        const member = memberIndex % schoolSize
        const fish = makeFish(index++, species, group, member, this.random)
        this.fish.push(fish)
      }
    }
    for (const fish of this.fish) this.updateVelocity(fish)
  }

  feed(x = .5, z = .5) {
    if (this.food.length + FOOD_PER_FEED > MAX_FOOD) return false
    const centerX = clamp(finite(x, .5), .055, .945)
    const centerZ = clamp(finite(z, .5), .055, .945)
    const top = 1 - (SURFACE_Y - .006) / TANK.height
    for (let i = 0; i < FOOD_PER_FEED; i++) {
      let px = centerX, pz = centerZ, bestClearance = -Infinity
      const clearanceAt = (candidateX: number, candidateZ: number) => {
        const point = toWorld(candidateX, top, candidateZ)
        let clearance = Infinity
        for (const fish of this.fish) {
          const position = toWorld(fish.x, fish.y, fish.z), direction = forward(fish.heading, fish.pitch)
          const { halfLength, radius } = fishDimensions(fish)
          const a = { x: position.x - direction.x * halfLength, y: position.y - direction.y * halfLength, z: position.z - direction.z * halfLength }
          const b = { x: position.x + direction.x * halfLength, y: position.y + direction.y * halfLength, z: position.z + direction.z * halfLength }
          clearance = Math.min(clearance, pointSegmentDistance(point, a, b) - radius)
        }
        return clearance
      }
      for (let attempt = 0; attempt < 24; attempt++) {
        px = clamp(centerX + (this.random() - .5) * .18, .055, .945)
        pz = clamp(centerZ + (this.random() - .5) * .28, .055, .945)
        const clearance = clearanceAt(px, pz)
        if (clearance > bestClearance) { bestClearance = clearance }
        if (clearance > .004) break
      }
      if (bestClearance <= .004) {
        let best: { x: number; z: number } | undefined
        for (let gx = 0; gx < 13; gx++) for (let gz = 0; gz < 11; gz++) {
          const candidateX = .055 + gx * .89 / 12, candidateZ = .055 + gz * .89 / 10
          const clearance = clearanceAt(candidateX, candidateZ)
          if (clearance > bestClearance) { bestClearance = clearance; best = { x: candidateX, z: candidateZ } }
        }
        if (best) { px = best.x; pz = best.z }
      }
      this.food.push({
        id: this.nextFoodId++, x: px, y: top + this.random() * .006, z: pz,
        age: 0, wobble: this.random() * TAU, radius: .0018 + this.random() * .0007,
        sinkSpeed: .016 + this.random() * .004, settled: false, settledFor: 0,
      })
    }
    this.fed++
    return true
  }

  tap(x: number, y: number) {
    const tx = clamp(finite(x, .5), 0, 1), ty = clamp(finite(y, .5), 0, 1)
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift()
    this.ripples.push({ x: tx, y: ty, age: 0 })
    this.panic = 1
    const hit = toWorld(tx, ty, .5)
    for (const fish of this.fish) {
      const world = toWorld(fish.x, fish.y, .5)
      const d = Math.hypot(world.x - hit.x, world.y - hit.y)
      const range = .31
      if (d < range) {
        fish.fear = Math.max(fish.fear, 1 - d / range)
        const direction = normalize({ x: world.x - hit.x, y: world.y - hit.y, z: (fish.z - .5) * TANK.depth * .7 })
        fish.scareX = direction.x; fish.scareY = direction.y; fish.scareZ = direction.z
      }
    }
  }

  trail(x: number, y: number) {
    if (this.bubbles.length >= MAX_BUBBLES) return
    for (let i = 0; i < 3 && this.bubbles.length < MAX_BUBBLES; i++) {
      this.bubbles.push({
        x: clamp(finite(x, .5) + (this.random() - .5) * .02, .02, .98),
        y: clamp(finite(y, .5), .04, .94),
        z: .35 + this.random() * .3,
        r: .002 + this.random() * .004,
        phase: this.random() * TAU,
      })
    }
  }

  step(dt: number, night: boolean, flow: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const elapsed = Math.min(dt, MAX_FRAME_DT)
    const current = clamp(finite(flow, 0), 0, 2)
    this.light += ((night ? 0 : 1) - this.light) * (1 - Math.exp(-2 * elapsed))
    let remaining = elapsed
    while (remaining > 1e-9) {
      const h = Math.min(MAX_STEP, remaining)
      this.tick(h, current)
      remaining -= h
    }
  }

  private tick(dt: number, flow: number) {
    this.time += dt
    this.panic = Math.max(0, this.panic - dt * .72)
    for (const fish of this.fish) fish.fear = Math.max(0, fish.fear - dt * 1.35)

    this.ripples = this.ripples.filter(ripple => (ripple.age += dt) < 1.6)
    if (this.random() < dt * .46 && this.bubbles.length < MAX_BUBBLES) {
      this.bubbles.push({ x: .92 + (this.random() - .5) * .018, y: .86, z: .18 + this.random() * .05, r: .0015 + this.random() * .0035, phase: this.random() * TAU })
    }
    this.bubbles = this.bubbles.filter(bubble => {
      bubble.y -= dt * (.045 + bubble.r * 6)
      bubble.x = clamp(bubble.x + Math.sin(this.time * 1.7 + bubble.phase) * dt * .004 * flow, .015, .985)
      return bubble.y > .045
    })

    this.updateFood(dt, flow)
    const targets = findTargets(this.fish, this.food)
    const schoolStats = this.schoolStats()
    for (const fish of this.fish) {
      const config = SPECIES_CONFIG[fish.species]
      const { radius, halfLength } = fishDimensions(fish)
      const position = toWorld(fish.x, fish.y, fish.z)
      fish.wanderTime -= dt
      if (fish.wanderTime <= 0) {
        fish.roamHeading = wrapAngle(fish.roamHeading + (this.random() - .5) * (fish.species === 'gourami' ? 1.35 : 2.0))
        fish.wanderTime = 1.6 + this.random() * 3.4
      }

      const currentForward = forward(fish.heading, fish.pitch)
      let wish = forward(fish.roamHeading + Math.sin(this.time * .35 + fish.phase) * .24, 0)
      const band = config.depthBand
      const bandY = fish.y < band[0] ? band[0] + .035 : fish.y > band[1] ? band[1] - .035 : band[0] + (band[1] - band[0]) * (.5 + .22 * Math.sin(this.time * .17 + fish.phase))
      const verticalError = clamp((fish.y - bandY) * TANK.height, -.09, .09)
      // Screen-down Y increases toward the substrate; positive world-up steering
      // must bring fish with a larger normalized Y back toward the upper band.
      wish.y += verticalError * 2.4

      const school = schoolStats.get(fish.school)
      if (school && config.schoolStrength > 0) {
        const toGroup = { x: school.position.x - position.x, y: school.position.y - position.y, z: school.position.z - position.z }
        const d = Math.hypot(toGroup.x, toGroup.y, toGroup.z)
        if (d > .04 && d < .30) {
          const strength = config.schoolStrength * clamp((d - .04) / .18, 0, 1) * .26
          wish = addVector(wish, normalize(toGroup), strength)
          wish = addVector(wish, normalize(school.forward), config.schoolStrength * .11)
        }
      }

      // Close fish make room even when they belong to another shoal.
      for (const other of this.fish) {
        if (other === fish) continue
        const otherPos = toWorld(other.x, other.y, other.z)
        const delta = { x: position.x - otherPos.x, y: position.y - otherPos.y, z: position.z - otherPos.z }
        const d = Math.hypot(delta.x, delta.y, delta.z)
        const separation = radius + fishDimensions(other).radius + .018
        if (d > 1e-7 && d < separation * 1.7) wish = addVector(wish, normalize(delta), clamp((separation * 1.7 - d) / separation, 0, 1.7) * .22)
      }

      const flake = targets.get(fish.id)
      let targetSpeed = config.cruiseSpeed * (.84 + .12 * Math.sin(this.time * .45 + fish.phase))
      fish.behaviorTime += dt
      if (fish.fear > .06) {
        fish.behavior = 'flee'
        wish = addVector(wish, { x: fish.scareX, y: fish.scareY, z: fish.scareZ }, 1.45 * fish.fear)
        targetSpeed = Math.min(config.maxSpeed, config.cruiseSpeed * (1.15 + fish.fear * .58))
      } else if (fish.species === 'cory' && !flake) {
        const cycle = Math.sin(this.time * .12 + fish.phase)
        if (cycle > .82) { fish.behavior = 'pause'; targetSpeed = 0 }
        else fish.behavior = 'cruise'
      } else if (flake) {
        fish.behavior = 'forage'
        const mouth = mouthPosition(fish), flakePos = foodPosition(flake)
        const toward = { x: flakePos.x - mouth.x, y: flakePos.y - mouth.y, z: flakePos.z - mouth.z }
        const d = Math.hypot(toward.x, toward.y, toward.z)
        // Feeding becomes the clear destination while the stored heading and
        // species turn limit still govern how the fish gets there.
        wish = addVector(wish, normalize(toward), d > .12 ? 7.0 : 5.0)
        targetSpeed = Math.min(config.maxSpeed, config.cruiseSpeed * (d > .13 ? 1.65 : 1.35))
      } else if (fish.species !== 'cory') fish.behavior = 'cruise'

      const escape = escapeVector(position, radius)
      const escapeStrength = Math.hypot(escape.x, escape.y, escape.z)
      if (escapeStrength > .01) wish = addVector(wish, normalize(escape), Math.min(2.2, escapeStrength * .9))
      // Current nudges the route; it never grants lateral movement independent of heading.
      wish.x += Math.sin(this.time * .32 + fish.phase) * .035 * flow
      wish.z += Math.cos(this.time * .29 + fish.phase * 1.7) * .035 * flow
      wish = normalize(wish)
      if (Math.hypot(wish.x, wish.y, wish.z) < .5) wish = currentForward

      const desiredHeading = Math.atan2(-wish.z, wish.x)
      const desiredPitch = Math.atan2(wish.y, Math.hypot(wish.x, wish.z))
      const headingError = wrapAngle(desiredHeading - fish.heading)
      const pitchError = desiredPitch - fish.pitch
      const yawAccel = config.turnRate * 2.4
      const pitchAccel = config.pitchRate * 2.2
      const targetYawRate = clamp(headingError * 2.6, -config.turnRate, config.turnRate)
      const targetPitchRate = clamp(pitchError * 2.2, -config.pitchRate, config.pitchRate)
      const yawRate = approach(fish.angularVelocity, targetYawRate, yawAccel * dt)
      const pitchRate = approach(fish.pitchVelocity, targetPitchRate, pitchAccel * dt)
      let heading = wrapAngle(fish.heading + yawRate * dt)
      let pitch = clamp(fish.pitch + pitchRate * dt, -.62, .62)
      const proposed = { position, heading, pitch }
      if (!poseIsClear(fish, proposed)) {
        heading = fish.heading
        pitch = fish.pitch
        fish.angularVelocity = approach(fish.angularVelocity, 0, yawAccel * dt)
        fish.pitchVelocity = approach(fish.pitchVelocity, 0, pitchAccel * dt)
      } else {
        fish.angularVelocity = yawRate
        fish.pitchVelocity = pitchRate
      }
      const rollTarget = clamp(-fish.angularVelocity * .12, -.24, .24)
      const rollRate = approach(fish.rollVelocity, (rollTarget - fish.roll) * 2.8, 1.1 * dt)
      fish.rollVelocity = rollRate
      fish.roll += rollRate * dt
      fish.heading = heading
      fish.pitch = pitch
      fish.speedTarget = clamp(targetSpeed, 0, config.maxSpeed)
      fish.speed = approach(fish.speed, fish.speedTarget, config.acceleration * dt)
      const direction = forward(fish.heading, fish.pitch)
      const normalized = toNormalized({ x: position.x + direction.x * fish.speed * dt, y: position.y + direction.y * fish.speed * dt, z: position.z + direction.z * fish.speed * dt })
      // toNormalized maps screen Y downward, so the world-space update above correctly negates pitch.
      const nextPosition = toWorld(normalized.x, normalized.y, normalized.z)
      const candidate = { position: nextPosition, heading: fish.heading, pitch: fish.pitch }
      if (poseIsClear(fish, candidate)) {
        const movement = distance(position, nextPosition)
        fish.x = normalized.x; fish.y = normalized.y; fish.z = normalized.z
        fish.stuckTime = movement < .00001 && fish.speed > .012 ? fish.stuckTime + dt : Math.max(0, fish.stuckTime - dt * .8)
      } else {
        // A blocked substep loses its translation. Steering and acceleration remain continuous.
        fish.stuckTime += dt
        if (fish.stuckTime > 1.25) {
          fish.roamHeading = wrapAngle(fish.heading + (this.random() < .5 ? -1 : 1) * (.75 + this.random() * .85))
          fish.stuckTime = 0
        }
      }
      this.updateVelocity(fish)
      if (fish.speed > .001) {
        const hz = config.strokeHz[0] + (config.strokeHz[1] - config.strokeHz[0]) * clamp(fish.speed / config.maxSpeed, 0, 1)
        fish.strokePhase = (fish.strokePhase + TAU * hz * dt) % TAU
      }
    }

    this.consumeFood()
  }

  private schoolStats() {
    const stats = new Map<string, { position: Vec3; forward: Vec3; count: number }>()
    for (const fish of this.fish) {
      const point = toWorld(fish.x, fish.y, fish.z), direction = forward(fish.heading, fish.pitch)
      let stat = stats.get(fish.school)
      if (!stat) { stat = { position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 0 }, count: 0 }; stats.set(fish.school, stat) }
      stat.position = addVector(stat.position, point)
      stat.forward = addVector(stat.forward, direction)
      stat.count++
    }
    for (const stat of stats.values()) {
      stat.position.x /= stat.count; stat.position.y /= stat.count; stat.position.z /= stat.count
      stat.forward = normalize(stat.forward)
    }
    return stats
  }

  private updateVelocity(fish: Fish) {
    const direction = forward(fish.heading, fish.pitch)
    fish.vx = direction.x * fish.speed / TANK.width
    fish.vy = -direction.y * fish.speed / TANK.height
    fish.vz = direction.z * fish.speed / TANK.depth
    fish.depth = fish.z
  }

  private updateFood(dt: number, flow: number) {
    const settledY = 1 - (FLOOR_Y + .004) / TANK.height
    this.food = this.food.filter(flake => {
      flake.age += dt
      if (flake.settled) flake.settledFor += dt
      flake.wobble += dt * (1.1 + flow * .3)
      flake.x = clamp(flake.x + Math.sin(this.time + flake.wobble) * dt * .0015 * flow / TANK.width, .035, .965)
      flake.z = clamp(flake.z + Math.cos(this.time * .7 + flake.wobble) * dt * .0011 * flow / TANK.depth, .035, .965)
      if (!flake.settled) {
        flake.y += flake.sinkSpeed * dt / TANK.height
        if (flake.y >= settledY) { flake.y = settledY; flake.sinkSpeed = 0; flake.settled = true }
      }
      return flake.age < MAX_FOOD_AGE
    })
  }

  private consumeFood() {
    if (!this.food.length) return
    const consumed = new Set<number>()
    for (const fish of this.fish) {
      const mouth = mouthPosition(fish)
      const mouthRadius = SPECIES_CONFIG[fish.species].mouthRadius * fish.size
      for (const flake of this.food) {
        if (consumed.has(flake.id) || !eligibleFood(fish, flake)) continue
        const mouthDistance = distance(mouth, foodPosition(flake))
        const contactRadius = mouthRadius + flake.radius
        if (mouthDistance <= contactRadius) {
          consumed.add(flake.id)
          this.eaten++
          this.eatenBySpecies[fish.species]++
          this.lastBite = {
            fishId: fish.id,
            foodId: flake.id,
            species: fish.species,
            mouthDistance,
            contactRadius,
            bodyCenterDistance: distance(toWorld(fish.x, fish.y, fish.z), foodPosition(flake)),
            foodY: flake.y,
            foodSettled: flake.settled,
          }
          fish.behavior = fish.species === 'cory' ? 'pause' : 'cruise'
          fish.behaviorTime = 0
          fish.targetFoodId = null
          break
        }
      }
    }
    if (consumed.size) this.food = this.food.filter(flake => !consumed.has(flake.id))
  }
}
