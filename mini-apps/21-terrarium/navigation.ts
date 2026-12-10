export type Point = { x: number; z: number }
export type Pose = Point & { heading: number }
export type RoutePose = Pose & { direction: -1 | 0 | 1 }

export const GROUND = { minX: -.287, maxX: .287, minZ: -.166, maxZ: .166 }
export const GECKO_MOUTH = .068
// The root is slightly behind the animal's centre of mass. Turning around this
// point gives the head and tail a real swept arc instead of spinning the whole
// silhouette around an implausible fixed point.
export const TURN_CENTER_ALONG = -.045
export const GECKO_FOOTPRINT = [
  [-.169586, -.009], [-.169586, .009], [-.12, -.016], [-.12, .016],
  [-.08, -.025], [-.08, .025], [-.04, -.042], [-.04, .042],
  [.032, -.042], [.032, .042], [.068005, -.012], [.068005, .012],
] as const
const BODY_CLEARANCE = [[-.159, .008], [-.13, .012], [-.10, .018], [-.07, .022], [-.035, .026], [0, .025], [.035, .020], [.059, .013]] as const
const FOOT_CORNERS = [[-.0325, -.037], [-.0325, .037], [.0255, -.037], [.0255, .037]] as const

// Ground-level footprints measured from the Blender environment, in glTF X/Z.
const obstacles = [
  [-.228, -.048, -.166, -.069], [.018, .077, -.158, -.108],
  [-.050, .032, -.166, -.086], [.075, .116, -.124, -.081],
  [.183, .257, -.116, -.063], [-.265, -.221, -.065, -.024],
  [-.287, -.236, .085, .129], [-.287, -.231, .001, .052],
  [.226, .287, -.047, .017], [.203, .287, .051, .151],
] as const

export const angleDifference = (to: number, from: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
export const smooth = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t) }
export function localPoint(pose: Pose, along: number, across = 0): Point {
  return { x: pose.x + along * Math.cos(pose.heading) + across * Math.sin(pose.heading), z: pose.z - along * Math.sin(pose.heading) + across * Math.cos(pose.heading) }
}
export function mouthPosition(x: number, z: number, heading: number) { return localPoint({ x, z, heading }, GECKO_MOUTH) }
export function footprintBounds(x: number, z: number, heading: number) {
  const points = GECKO_FOOTPRINT.map(([along, across]) => localPoint({ x, z, heading }, along, across))
  return { minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)), minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)) }
}
export function openGround(x: number, z: number, radius = .004) {
  if (x - radius < GROUND.minX || x + radius > GROUND.maxX || z - radius < GROUND.minZ || z + radius > GROUND.maxZ) return false
  for (const [minX, maxX, minZ, maxZ] of obstacles) if (x + radius > minX && x - radius < maxX && z + radius > minZ && z - radius < maxZ) return false
  return true
}
export function safePose(x: number, z: number, heading: number) {
  const cosine = Math.cos(heading), sine = Math.sin(heading)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const [along, across] of GECKO_FOOTPRINT) {
    const pointX = x + along * cosine + across * sine, pointZ = z - along * sine + across * cosine
    if (pointX < minX) minX = pointX
    if (pointX > maxX) maxX = pointX
    if (pointZ < minZ) minZ = pointZ
    if (pointZ > maxZ) maxZ = pointZ
  }
  if (minX < GROUND.minX || maxX > GROUND.maxX || minZ < GROUND.minZ || maxZ > GROUND.maxZ) return false
  for (const [along, radius] of BODY_CLEARANCE) {
    if (!openGround(x + along * cosine, z - along * sine, radius + .002)) return false
  }
  for (const [along, across] of FOOT_CORNERS) if (!openGround(x + along * cosine + across * sine, z - along * sine + across * cosine, .005)) return false
  return true
}
export function foodClearance(food: Point, x: number, z: number, heading: number) {
  const dx = food.x - x, dz = food.z - z, along = dx * Math.cos(heading) - dz * Math.sin(heading), across = dx * Math.sin(heading) + dz * Math.cos(heading)
  const halfWidth = along < -.08 ? .024 : along > .055 ? .023 : .041
  return Math.hypot(Math.max(-.172 - along, 0, along - .089), Math.max(Math.abs(across) - halfWidth, 0))
}

type SearchNode = Pose & { cost: number; score: number; parent: SearchNode | null; direction: -1 | 0 | 1 }
class Queue {
  values: SearchNode[] = []
  push(node: SearchNode) {
    const a = this.values; a.push(node); let i = a.length - 1
    while (i > 0) { const parent = (i - 1) >> 1; if (a[parent].score <= node.score) break; a[i] = a[parent]; i = parent }
    a[i] = node
  }
  pop() {
    const a = this.values, first = a[0], last = a.pop()!
    if (a.length) {
      let i = 0
      while (i * 2 + 1 < a.length) { let child = i * 2 + 1; if (child + 1 < a.length && a[child + 1].score < a[child].score) child++; if (last.score <= a[child].score) break; a[i] = a[child]; i = child }
      a[i] = last
    }
    return first
  }
}
const key = (p: Pose) => `${Math.round(p.x / .008)},${Math.round(p.z / .008)},${Math.round((angleDifference(p.heading, 0) + Math.PI) / (Math.PI / 12)) % 24}`
function rootAtCenter(center: Point, heading: number): Point {
  return { x: center.x - TURN_CENTER_ALONG * Math.cos(heading), z: center.z + TURN_CENTER_ALONG * Math.sin(heading) }
}

function primitive(p: Pose, length: number, turn: number) {
  const center = localPoint(p, TURN_CENTER_ALONG), result = { ...p }
  // The footprint can clip an obstacle during a small part of a turn even
  // when both endpoints are clear. Sample the swept arc finely enough that a
  // route never asks the controller to cross such an unsafe angular interval.
  const steps = Math.max(8, Math.ceil(Math.abs(turn) / .008), Math.ceil(Math.abs(length) / .001))
  for (let i = 0; i < steps; i++) {
    result.heading += turn / steps
    center.x += Math.cos(result.heading) * length / steps
    center.z -= Math.sin(result.heading) * length / steps
    const root = rootAtCenter(center, result.heading)
    result.x = root.x; result.z = root.z
    if (!safePose(result.x, result.z, result.heading)) return null
  }
  return result
}

/** Forward arcs and small, stepped turns around the body centre. */
export function planRoute(start: Pose, goal: Pose, budget = 4500): RoutePose[] | null {
  if (!safePose(goal.x, goal.z, goal.heading)) return null
  const heuristic = (p: Pose) => Math.hypot(goal.x - p.x, goal.z - p.z) + Math.abs(angleDifference(goal.heading, p.heading)) * .015
  const queue = new Queue(), best = new Map<string, number>()
    const first: SearchNode = { ...start, cost: 0, score: heuristic(start), parent: null, direction: 0 }; queue.push(first); best.set(key(first), 0)
  for (let visits = 0; queue.values.length && visits < budget; visits++) {
    const p = queue.pop(), distance = Math.hypot(p.x - goal.x, p.z - goal.z)
    if (distance < .009 && Math.abs(angleDifference(goal.heading, p.heading)) < .19) {
      const route: RoutePose[] = []; let node: SearchNode | null = p
      while (node?.parent) { route.push({ x: node.x, z: node.z, heading: node.heading, direction: node.direction }); node = node.parent }
      return route.reverse()
    }
    // Reverse is a short escape step for tight corners where the tail cannot
    // safely swing through a forward turn. Its higher path cost keeps forward
    // walking preferred whenever both routes are available.
    for (const [length, turn] of [[.012, 0], [.012, Math.PI / 12], [.012, -Math.PI / 12], [-.008, 0], [-.008, Math.PI / 12], [-.008, -Math.PI / 12], [0, Math.PI / 12], [0, -Math.PI / 12]]) {
      const next = primitive(p, length, turn)
      if (!next) continue
      const cost = p.cost + (length > 0 ? length : length < 0 ? -length * 1.5 : .008) + Math.abs(turn) * .008, id = key(next)
      if ((best.get(id) ?? Infinity) <= cost) continue
      best.set(id, cost); queue.push({ ...next, cost, score: cost + heuristic(next), parent: p, direction: length < 0 ? -1 : length > 0 ? 1 : 0 })
    }
  }
  return null
}

export function findReachablePose(start: Pose, accept: (pose: Pose, route: RoutePose[]) => boolean, budget = 2600): { goal: Pose; route: RoutePose[] } | null {
  const queue = new Queue(), best = new Map<string, number>()
  const first: SearchNode = { ...start, cost: 0, score: 0, parent: null, direction: 0 }; queue.push(first); best.set(key(first), 0)
  for (let visits = 0; queue.values.length && visits < budget; visits++) {
    const p = queue.pop()
    if (p.cost > .025 && p.cost < .22) {
      const route: RoutePose[] = []; let node: SearchNode | null = p
      while (node?.parent) { route.push({ x: node.x, z: node.z, heading: node.heading, direction: node.direction }); node = node.parent }
      route.reverse()
      if (accept(p, route)) return { goal: { x: p.x, z: p.z, heading: p.heading }, route }
    }
    for (const [length, turn] of [[.012, 0], [.012, Math.PI / 12], [.012, -Math.PI / 12], [-.008, 0], [-.008, Math.PI / 12], [-.008, -Math.PI / 12], [0, Math.PI / 12], [0, -Math.PI / 12]]) {
      const next = primitive(p, length, turn)
      if (!next) continue
      const cost = p.cost + (length > 0 ? length : length < 0 ? -length * 1.5 : .008) + Math.abs(turn) * .008, id = key(next)
      if (cost > .24 || (best.get(id) ?? Infinity) <= cost) continue
      best.set(id, cost); queue.push({ ...next, cost, score: cost, parent: p, direction: length < 0 ? -1 : length > 0 ? 1 : 0 })
    }
  }
  return null
}

/** Explore one bounded reachability graph and return its best accepted pose. */
export function findBestReachablePose(start: Pose, score: (pose: Pose) => number | null, budget = 3000, maxCost = .42, stopScore = -Infinity): { goal: Pose; route: RoutePose[] } | null {
  const queue = new Queue(), best = new Map<string, number>()
  const first: SearchNode = { ...start, cost: 0, score: 0, parent: null, direction: 0 }; queue.push(first); best.set(key(first), 0)
  let chosen: SearchNode | null = null, chosenScore = Infinity
  for (let visits = 0; visits < budget && queue.values.length; visits++) {
    const p = queue.pop()
    if (p.cost > .025 && p.cost < maxCost) {
      const candidateScore = score(p)
      if (candidateScore !== null && candidateScore < chosenScore) { chosen = p; chosenScore = candidateScore }
      if (candidateScore !== null && candidateScore <= stopScore) break
    }
    for (const [length, turn] of [[.012, 0], [.012, Math.PI / 12], [.012, -Math.PI / 12], [-.008, 0], [-.008, Math.PI / 12], [-.008, -Math.PI / 12], [0, Math.PI / 12], [0, -Math.PI / 12]]) {
      const next = primitive(p, length, turn)
      if (!next) continue
      const cost = p.cost + (length > 0 ? length : length < 0 ? -length * 1.5 : .008) + Math.abs(turn) * .008, id = key(next)
      if (cost > maxCost || (best.get(id) ?? Infinity) <= cost) continue
      best.set(id, cost); queue.push({ ...next, cost, score: cost, parent: p, direction: length < 0 ? -1 : length > 0 ? 1 : 0 })
    }
  }
  if (!chosen) return null
  const route: RoutePose[] = []; let node: SearchNode | null = chosen
  while (node?.parent) { route.push({ x: node.x, z: node.z, heading: node.heading, direction: node.direction }); node = node.parent }
  return { goal: { x: chosen.x, z: chosen.z, heading: chosen.heading }, route: route.reverse() }
}
