/** Pure deterministic maze engine. Coordinates refer to the wall grid, including its border. */
export type Size = 'small' | 'medium' | 'large'
export type Branches = 'low' | 'normal' | 'high'
export type Direction = 'up' | 'right' | 'down' | 'left'
export type Settings = { seed: number; size: Size; branches: Branches }
export type Point = { x: number; y: number }
export type Maze = Settings & { width: number; height: number; walls: number[]; start: Point; exit: Point }
export const SIZES: Record<Size, number> = { small: 7, medium: 11, large: 15 }
export const DIRECTIONS: Record<Direction, Point> = {
  up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 },
}
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const indexOf = (maze: Pick<Maze, 'width'>, p: Point): number => p.y * maze.width + p.x
export function isOpen(maze: Maze, x: number, y: number): boolean {
  return x >= 0 && x < maze.width && y >= 0 && y < maze.height && maze.walls[y * maze.width + x] === 0
}
export function neighbors(maze: Maze, p: Point): Point[] {
  return Object.values(DIRECTIONS).map(d => ({ x: p.x + d.x, y: p.y + d.y })).filter(q => isOpen(maze, q.x, q.y))
}
export function distances(maze: Maze, from: Point): number[] {
  const result = Array<number>(maze.walls.length).fill(-1)
  const queue = [from]
  result[indexOf(maze, from)] = 0
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]
    for (const q of neighbors(maze, p)) if (result[indexOf(maze, q)] === -1) {
      result[indexOf(maze, q)] = result[indexOf(maze, p)] + 1
      queue.push(q)
    }
  }
  return result
}
export function findRoute(maze: Maze, from: Point = maze.start, to: Point = maze.exit): Point[] {
  const d = distances(maze, to)
  if (d[indexOf(maze, from)] < 0) return []
  const route = [{ ...from }]
  while (d[indexOf(maze, route[route.length - 1])] > 0) {
    const p = route[route.length - 1]
    const next = neighbors(maze, p).find(q => d[indexOf(maze, q)] === d[indexOf(maze, p)] - 1)
    if (!next) return []
    route.push(next)
  }
  return route
}
export function generateMaze(settings: Settings): Maze {
  const side = SIZES[settings.size]
  const width = side * 2 + 1
  const rng = random(settings.seed)
  const walls = Array<number>(width * width).fill(1)
  const start = { x: Math.floor(side / 2) * 2 + 1, y: Math.floor(side / 2) * 2 + 1 }
  const maze: Maze = { ...settings, width, height: width, walls, start, exit: { x: 1, y: 1 } }
  const dirs = Object.values(DIRECTIONS)
  // Recursive backtracker, expressed with a stack so a large maze cannot overflow the JS call stack.
  // Low branches keeps long straight corridors; high prefers turns and highly connected next cells.
  const stack: Array<Point & { heading: number }> = [{ ...start, heading: -1 }]
  walls[indexOf(maze, start)] = 0
  while (stack.length) {
    const current = stack[stack.length - 1]
    const candidates = dirs.map((d, heading) => ({ x: current.x + d.x * 2, y: current.y + d.y * 2, heading }))
      .filter(p => p.x > 0 && p.x < width - 1 && p.y > 0 && p.y < width - 1 && walls[indexOf(maze, p)] === 1)
    if (!candidates.length) { stack.pop(); continue }
    const straight = candidates.find(p => p.heading === current.heading)
    const keepStraight = settings.branches === 'low' ? .94 : settings.branches === 'normal' ? .45 : .04
    let next = candidates[Math.floor(rng() * candidates.length)]
    if (straight && rng() < keepStraight) next = straight
    else if (settings.branches === 'high') {
      // Prefer an inward turn: leave boundary cells for short side branches on backtracking.
      const turns = candidates.filter(p => p.heading !== current.heading)
      if (turns.length) {
        const scored = turns.map(p => ({ p, score: dirs.filter(d => {
          const x = p.x + d.x * 2, y = p.y + d.y * 2
          return x > 0 && x < width - 1 && y > 0 && y < width - 1 && walls[y * width + x] === 1
        }).length + rng() * .8 }))
        scored.sort((a, b) => b.score - a.score)
        next = scored[0].p
      }
    }
    walls[((current.y + next.y) / 2) * width + (current.x + next.x) / 2] = 0
    walls[indexOf(maze, next)] = 0
    stack.push(next)
  }
  // Spawn at the junction nearest the centre, so the very first view offers a real choice.
  const junctions: Point[] = []
  for (let y = 1; y < width; y += 2) for (let x = 1; x < width; x += 2) {
    if (neighbors(maze, { x, y }).length >= 3) junctions.push({ x, y })
  }
  junctions.sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y))
  maze.start = junctions[0] ?? start
  const d = distances(maze, maze.start)
  let furthest = -1
  for (let y = 1; y < width; y += 2) for (let x = 1; x < width; x += 2) {
    if ((x === 1 || y === 1 || x === width - 2 || y === width - 2) && d[y * width + x] > furthest) {
      furthest = d[y * width + x]; maze.exit = { x, y }
    }
  }
  return maze
}
export function move(maze: Maze, p: Point, direction: Direction): Point {
  const d = DIRECTIONS[direction]
  return isOpen(maze, p.x + d.x, p.y + d.y) ? { x: p.x + d.x, y: p.y + d.y } : p
}
/** Grid DDA. A ray stops at the FIRST solid cell, including at exactly aligned corners. */
export function castRay(maze: Maze, origin: Point, angle: number, radius: number): Point {
  const dx = Math.cos(angle), dy = Math.sin(angle)
  let x = Math.floor(origin.x), y = Math.floor(origin.y)
  const stepX = dx < 0 ? -1 : 1, stepY = dy < 0 ? -1 : 1
  const deltaX = Math.abs(1 / dx), deltaY = Math.abs(1 / dy)
  let maxX = (dx < 0 ? origin.x - x : x + 1 - origin.x) * deltaX
  let maxY = (dy < 0 ? origin.y - y : y + 1 - origin.y) * deltaY
  let t = 0
  while (t < radius) {
    if (Math.abs(maxX - maxY) < 1e-9) {
      t = maxX
      if (!isOpen(maze, x + stepX, y) || !isOpen(maze, x, y + stepY)) break
      x += stepX; y += stepY; maxX += deltaX; maxY += deltaY
    } else if (maxX < maxY) { t = maxX; x += stepX; maxX += deltaX }
    else { t = maxY; y += stepY; maxY += deltaY }
    if (!isOpen(maze, x, y)) break
  }
  t = Math.min(radius, t)
  return { x: origin.x + dx * t, y: origin.y + dy * t }
}
export function hasLineOfSight(maze: Maze, from: Point, to: Point, radius = 6): boolean {
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy)
  if (length > radius) return false
  const hit = castRay(maze, from, Math.atan2(dy, dx), length)
  return Math.hypot(hit.x - from.x, hit.y - from.y) >= length - .001
}
export function encodeCode(settings: Settings): string {
  return `T1-${{ small: 'S', medium: 'M', large: 'L' }[settings.size]}${{ low: 'L', normal: 'N', high: 'H' }[settings.branches]}-${settings.seed.toString(36).toUpperCase()}`
}
export function parseCode(input: string): Settings | null {
  let value = input.trim()
  if (value.length > 2048) return null
  if (/^https?:\/\//i.test(value)) {
    try { value = new URL(value).hash.slice(1) } catch { return null }
  }
  value = value.replace(/^#/, '').replace(/^maze=/, '').toUpperCase()
  const match = /^T1-([SML])([LNH])-([0-9A-Z]{1,7})$/.exec(value)
  if (!match) return null
  const seed = Number.parseInt(match[3], 36)
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) return null
  const size = ({ S: 'small', M: 'medium', L: 'large' } as const)[match[1] as 'S' | 'M' | 'L']
  const branches = ({ L: 'low', N: 'normal', H: 'high' } as const)[match[2] as 'L' | 'N' | 'H']
  return { seed, size, branches }
}
