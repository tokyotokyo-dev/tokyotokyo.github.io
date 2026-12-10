import { CAR, WORLD, forward, parkingAssessment, vehicleCorners, type Game, type Obstacle, type Pose, type Vec } from './engine'

type Track = { a: Vec; b: Vec; age: number }
type Smoke = Vec & { vx: number; vy: number; age: number; life: number; size: number }
export type Effects = { tracks: Track[]; smoke: Smoke[]; previous: Vec[] | null; emission: number; reduced: boolean }
export function createEffects(): Effects {
  return { tracks: [], smoke: [], previous: null, emission: 0, reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches }
}

export function updateEffects(effects: Effects, game: Game, dt: number) {
  for (const track of effects.tracks) track.age += dt
  effects.tracks = effects.tracks.filter(track => track.age < 24)
  for (const p of effects.smoke) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.size += dt * .36 }
  effects.smoke = effects.smoke.filter(p => p.age < p.life)
  effects.emission += dt
  const car = game.car, speed = Math.hypot(car.vx, car.vy), slip = Math.abs(game.slip)
  const skidding = speed > 2 && (slip > .13 || game.hitFlash > 0)
  if (!skidding) { effects.previous = null; return }
  if (effects.emission < .045) return
  effects.emission = 0
  const f = forward(car.angle), right = { x: Math.cos(car.angle), y: Math.sin(car.angle) }
  const tires = [-.73, .73].map(side => ({ x: car.x - f.x * 1.35 + right.x * side, y: car.y - f.y * 1.35 + right.y * side }))
  if (effects.previous) {
    for (let i = 0; i < tires.length; i++) effects.tracks.push({ a: effects.previous[i], b: tires[i], age: 0 })
  }
  effects.previous = tires
  if (!effects.reduced && slip > .22) {
    for (const tire of tires) effects.smoke.push({ ...tire, vx: -car.vx * .07 + (Math.random() - .5) * .4, vy: -car.vy * .07 + (Math.random() - .5) * .4, age: 0, life: .65 + Math.random() * .5, size: .16 })
  }
  if (effects.tracks.length > 360) effects.tracks.splice(0, effects.tracks.length - 360)
  if (effects.smoke.length > 54) effects.smoke.splice(0, effects.smoke.length - 54)
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius)
}
function line(ctx: CanvasRenderingContext2D, points: Vec[], close = false) {
  ctx.beginPath()
  points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y))
  if (close) ctx.closePath()
}
let asphalt: HTMLCanvasElement | null = null
function texture() {
  if (asphalt) return asphalt
  asphalt = document.createElement('canvas'); asphalt.width = 160; asphalt.height = 160
  const ctx = asphalt.getContext('2d')!
  ctx.fillStyle = '#263237'; ctx.fillRect(0, 0, 160, 160)
  let seed = 18
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 0; i < 4200; i++) {
    const shade = Math.round(31 + random() * 32)
    ctx.fillStyle = `rgba(${shade},${shade + 7},${shade + 9},${.08 + random() * .2})`
    ctx.fillRect(random() * 160, random() * 160, .35 + random() * 1.5, .35 + random() * .8)
  }
  return asphalt
}

function drawYardDetails(ctx: CanvasRenderingContext2D, game: Game) {
  // A narrow concrete lip makes the collision edge legible without turning
  // the whole yard into a caution stripe.
  ctx.fillStyle = '#a5b6ad12'
  ctx.fillRect(0, 0, WORLD.width, .72); ctx.fillRect(0, WORLD.height - .72, WORLD.width, .72)
  ctx.fillRect(0, 0, .72, WORLD.height); ctx.fillRect(WORLD.width - .72, 0, .72, WORLD.height)
  ctx.strokeStyle = '#d8d6c27d'; ctx.lineWidth = .075
  ctx.strokeRect(.78, .78, WORLD.width - 1.56, WORLD.height - 1.56)
  ctx.strokeStyle = '#d3b56d54'; ctx.lineWidth = .08; ctx.setLineDash([.34, 1.4])
  ctx.strokeRect(.96, .96, WORLD.width - 1.92, WORLD.height - 1.92); ctx.setLineDash([])

  // Fixed drainage grates, curb joints and scuffed patches add scale cues while
  // staying outside every level's authored driveable paths and collision shapes.
  for (const y of [5, 16, 28]) {
    ctx.fillStyle = '#0c1416'; rounded(ctx, 1.25, y, .42, 1.35, .08); ctx.fill()
    ctx.strokeStyle = '#63706b7a'; ctx.lineWidth = .055
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(1.3, y + .16 + i * .2); ctx.lineTo(1.62, y + .16 + i * .2); ctx.stroke() }
    ctx.strokeStyle = '#a8a89236'; ctx.lineWidth = .05
    ctx.beginPath(); ctx.moveTo(1.05, y - .15); ctx.lineTo(1.78, y - .15); ctx.moveTo(1.05, y + 1.5); ctx.lineTo(1.78, y + 1.5); ctx.stroke()
  }
  for (const x of [5, 14, 23]) {
    ctx.strokeStyle = '#bbb89a31'; ctx.lineWidth = .055
    ctx.beginPath(); ctx.moveTo(x, .98); ctx.lineTo(x, 1.45); ctx.moveTo(x, WORLD.height - 1.45); ctx.lineTo(x, WORLD.height - .98); ctx.stroke()
  }

  // Pools are fixed under the yard lamps. Their subdued reflections give the
  // wet asphalt a physical reading without reducing the contrast of paint.
  for (const [x, y, rx, ry, angle] of [[26.35, 3.1, 4.7, 2.1, -.12], [26.35, 30.9, 4.7, 2.1, .1], [3.8, 20.5, 2.9, .7, -.7], [18.4, 4.2, 3.8, .55, -.18], [11.2, 29.2, 4.2, .7, .12]]) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle)
    const pool = ctx.createRadialGradient(0, 0, .12, 0, 0, rx)
    pool.addColorStop(0, '#9bb6b711'); pool.addColorStop(.72, '#9bb6b708'); pool.addColorStop(1, '#9bb6b500')
    ctx.fillStyle = pool; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#a9c0c012'; ctx.lineWidth = .045
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-rx * .68, i * .12); ctx.lineTo(rx * .52, i * .12); ctx.stroke() }
    ctx.restore()
  }

  // Two wall lights anchor the long drive lanes and retain warm night vision.
  for (const y of [3, 31]) {
    const glow = ctx.createRadialGradient(26.4, y, .15, 26.4, y, 5.8)
    glow.addColorStop(0, '#ffc7741d'); glow.addColorStop(.45, '#ffc7740a'); glow.addColorStop(1, '#ffc77400')
    ctx.fillStyle = glow; ctx.fillRect(20, y - 5.8, 7, 11.6)
    ctx.fillStyle = '#182022'; rounded(ctx, 26.12, y - .35, .62, .72, .1); ctx.fill()
    ctx.strokeStyle = '#a8a28a'; ctx.lineWidth = .06; ctx.stroke()
    ctx.fillStyle = '#f0dcae'; rounded(ctx, 26.23, y - .22, .4, .44, .08); ctx.fill()
    ctx.fillStyle = '#fff0c7'; ctx.beginPath(); ctx.arc(26.43, y, .11, 0, Math.PI * 2); ctx.fill()
  }

}

function parkingBay(ctx: CanvasRenderingContext2D, pose: Pose, width: number, length: number, occupied = false) {
  const f = forward(pose.angle), r = { x: Math.cos(pose.angle), y: Math.sin(pose.angle) }
  const point = (side: number, along: number): Vec => ({ x: pose.x + r.x * side * width / 2 + f.x * along * length / 2, y: pose.y + r.y * side * width / 2 + f.y * along * length / 2 })
  const rearLeft = point(-1, -1), rearRight = point(1, -1), frontLeft = point(-1, 1), frontRight = point(1, 1)
  ctx.strokeStyle = occupied ? '#d3d5c45f' : '#d3d5c493'; ctx.lineWidth = .085; ctx.lineCap = 'butt'
  ctx.beginPath()
  ctx.moveTo(rearLeft.x, rearLeft.y); ctx.lineTo(frontLeft.x, frontLeft.y)
  ctx.moveTo(rearRight.x, rearRight.y); ctx.lineTo(frontRight.x, frontRight.y)
  ctx.moveTo(rearLeft.x, rearLeft.y); ctx.lineTo(rearRight.x, rearRight.y)
  ctx.stroke()
  if (occupied) {
    const a = point(-.66, .88), b = point(.66, .88)
    ctx.strokeStyle = '#d2cfba66'; ctx.lineWidth = .065
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
  } else {
    // Short mouth bars leave the access side open and agree with reverse entry.
    for (const side of [-1, 1]) {
      const a = point(side, .84), b = point(side * .67, .84)
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    }
  }
}

function drawCar(ctx: CanvasRenderingContext2D, pose: Pose, color: string, steering = 0, player = false, braking = false, reverse = false) {
  ctx.save(); ctx.translate(pose.x, pose.y); ctx.rotate(pose.angle)
  if (player) {
    // Light is painted into the world, so both beams turn with the actual car heading.
    for (const x of [-.62, .62]) {
      const beam = ctx.createRadialGradient(x, -1.9, .05, x, -1.9, 8.5)
      beam.addColorStop(0, '#ffe4ad50'); beam.addColorStop(.2, '#ffe3a91a'); beam.addColorStop(.65, '#ffe3a909'); beam.addColorStop(1, '#ffe5af00')
      ctx.fillStyle = beam
      ctx.beginPath(); ctx.moveTo(x - .22, -1.9); ctx.lineTo(x - 2.35, -10); ctx.quadraticCurveTo(x, -11, x + 2.35, -10); ctx.lineTo(x + .22, -1.9); ctx.closePath(); ctx.fill()
    }
  }
  ctx.fillStyle = '#0205078a'; rounded(ctx, -.99, -1.96, 2.18, 4.58, .38); ctx.fill()
  for (const side of [-1, 1]) {
    for (const axle of [-1.32, 1.32]) {
      ctx.save(); ctx.translate(side * .91, axle); if (axle < 0) ctx.rotate(steering)
      ctx.fillStyle = '#080c0e'; rounded(ctx, -.17, -.46, .34, .92, .08); ctx.fill()
      ctx.fillStyle = '#4e5a5c'; ctx.fillRect(side > 0 ? .1 : -.15, -.31, .06, .62)
      ctx.fillStyle = '#87948f'; ctx.fillRect(-.1, -.28, .05, .56)
      ctx.restore()
    }
  }
  ctx.fillStyle = color; rounded(ctx, -.92, -2.12, 1.84, 4.24, .31); ctx.fill()
  ctx.strokeStyle = '#ffffff2b'; ctx.lineWidth = .055
  ctx.beginPath(); ctx.moveTo(-.79, -1.83); ctx.lineTo(-.79, 1.48); ctx.moveTo(.79, -1.83); ctx.lineTo(.79, 1.48); ctx.stroke()
  ctx.strokeStyle = '#0a111444'; ctx.lineWidth = .07
  ctx.beginPath(); ctx.moveTo(-.73, .7); ctx.lineTo(.73, .7); ctx.moveTo(-.73, 1.38); ctx.lineTo(.73, 1.38); ctx.stroke()
  for (const side of [-1, 1]) {
    ctx.fillStyle = player ? '#b9d4c7' : '#9ca9a3'
    rounded(ctx, side * .93 - .07, -.69, .18, .28, .07); ctx.fill()
    ctx.fillStyle = '#273539'; rounded(ctx, side * .74 - (side < 0 ? .015 : 0), .89, .07, .22, .025); ctx.fill()
  }
  ctx.strokeStyle = '#17252858'; ctx.lineWidth = .045
  ctx.beginPath(); ctx.moveTo(-.65, -1.45); ctx.quadraticCurveTo(0, -1.62, .65, -1.45); ctx.moveTo(-.62, 1.53); ctx.quadraticCurveTo(0, 1.65, .62, 1.53); ctx.stroke()
  ctx.fillStyle = player ? '#f1f1e6' : '#ffffff2b'; rounded(ctx, -.77, -1.92, 1.54, 1.2, .16); ctx.fill()
  ctx.fillStyle = player ? '#77cfc5' : '#ffffff20'; rounded(ctx, -.74, -.68, 1.48, 1.94, .23); ctx.fill()
  ctx.fillStyle = '#14282c'; ctx.beginPath(); ctx.moveTo(-.71, -.67); ctx.lineTo(.71, -.67); ctx.lineTo(.59, -.02); ctx.lineTo(-.59, -.02); ctx.closePath(); ctx.fill()
  ctx.fillStyle = player ? '#355b61' : '#294449'; ctx.beginPath(); ctx.moveTo(-.53, -.56); ctx.lineTo(.58, -.56); ctx.lineTo(.49, -.13); ctx.lineTo(-.2, -.13); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = '#c8e2dc55'; ctx.lineWidth = .045
  ctx.beginPath(); ctx.moveTo(.04, -.55); ctx.lineTo(.04, -.12); ctx.moveTo(-.61, -.02); ctx.lineTo(.61, -.02); ctx.stroke()
  ctx.fillStyle = '#13262a'; rounded(ctx, -.58, .83, 1.16, .5, .1); ctx.fill()
  ctx.fillStyle = player ? '#263e41' : '#26383a'; rounded(ctx, -.45, .95, .9, .24, .07); ctx.fill()
  ctx.fillStyle = '#0b191b'; ctx.fillRect(-.8, -.36, .09, 1.13); ctx.fillRect(.71, -.36, .09, 1.13)
  ctx.fillStyle = player ? '#b9e4d9' : '#ffffff18'; ctx.fillRect(-.5, .16, 1, .47)
  ctx.fillStyle = '#a1bab3'; ctx.fillRect(-.8, 1.65, 1.6, .07)
  ctx.fillStyle = '#e0e9d8'; rounded(ctx, -1.07, -.57, .26, .3, .06); ctx.fill(); rounded(ctx, .81, -.57, .26, .3, .06); ctx.fill()
  ctx.fillStyle = player ? '#fff0c6' : '#cfc9b3'; ctx.fillRect(-.78, -2.08, .42, .15); ctx.fillRect(.36, -2.08, .42, .15)
  ctx.fillStyle = braking ? '#ff6851' : '#c25846'; ctx.fillRect(-.8, 1.94, .41, .15); ctx.fillRect(.39, 1.94, .41, .15)
  if (player && reverse) { ctx.fillStyle = '#f1edda'; ctx.fillRect(-.43, 1.97, .2, .09); ctx.fillRect(.23, 1.97, .2, .09) }
  if (player && braking) { ctx.fillStyle = '#fb684625'; ctx.beginPath(); ctx.ellipse(0, 2.5, 1.2, 1, 0, 0, Math.PI * 2); ctx.fill() }
  ctx.restore()
}

function drawObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
  if (obstacle.kind === 'car') { drawCar(ctx, obstacle, obstacle.color ?? '#536776'); return }
  ctx.save(); ctx.translate(obstacle.x, obstacle.y); ctx.rotate(obstacle.angle)
  if (obstacle.kind === 'cone') {
    ctx.fillStyle = '#04070b70'; ctx.beginPath(); ctx.ellipse(.18, .28, .52, .33, -.4, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#a9542e'; rounded(ctx, -.37, -.37, .74, .74, .08); ctx.fill()
    ctx.fillStyle = '#e97b37'; ctx.beginPath(); ctx.arc(0, -.06, .29, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#ffe0b6'; ctx.lineWidth = .09; ctx.beginPath(); ctx.arc(0, -.06, .18, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = '#ffb36d'; ctx.beginPath(); ctx.arc(0, -.1, .09, 0, Math.PI * 2); ctx.fill()
  } else {
    const w = obstacle.width, h = obstacle.length
    ctx.fillStyle = obstacle.kind === 'island' ? '#344044' : obstacle.kind === 'wall' ? '#424a4b' : '#495154'
    rounded(ctx, -w / 2, -h / 2, w, h, obstacle.kind === 'island' ? .35 : .07); ctx.fill()
    ctx.strokeStyle = '#89908365'; ctx.lineWidth = .13; ctx.stroke()
    ctx.save(); ctx.clip()
    if (obstacle.kind === 'wall') {
      // Spaced reflectors mark a continuous curb; the collision edge itself
      // remains defined by the level geometry.
      ctx.fillStyle = '#d3bd7a66'
      if (w > h) {
        for (let x = -w / 2 + 2.4; x < w / 2 - .4; x += 5.2) {
          rounded(ctx, x, -.09, .34, .18, .05); ctx.fill()
        }
      } else {
        for (let y = -h / 2 + 2.4; y < h / 2 - .4; y += 5.2) {
          rounded(ctx, -.09, y, .18, .34, .05); ctx.fill()
        }
      }
      ctx.strokeStyle = '#c8c8b65c'; ctx.lineWidth = .06
      ctx.beginPath()
      if (w > h) { ctx.moveTo(-w / 2, h / 2 - .11); ctx.lineTo(w / 2, h / 2 - .11) }
      else { ctx.moveTo(w / 2 - .11, -h / 2); ctx.lineTo(w / 2 - .11, h / 2) }
      ctx.stroke()
    } else if (obstacle.kind === 'island') {
      ctx.strokeStyle = '#a6a38e75'; ctx.lineWidth = .12
      rounded(ctx, -w / 2 + .12, -h / 2 + .12, w - .24, h - .24, .2); ctx.stroke()
      ctx.strokeStyle = '#171f22'; ctx.lineWidth = .14
      for (let y = -h / 2 + .48; y < h / 2 - .2; y += .55) { ctx.beginPath(); ctx.moveTo(-w / 2 + .24, y); ctx.lineTo(w / 2 - .24, y); ctx.stroke() }
      ctx.strokeStyle = '#9c9c8a70'; ctx.lineWidth = .055
      for (const x of [-w / 2 + .32, w / 2 - .32]) {
        for (let y = -h / 2 + .5; y < h / 2 - .3; y += .95) { ctx.beginPath(); ctx.arc(x, y, .055, 0, Math.PI * 2); ctx.stroke() }
      }
      ctx.save(); rounded(ctx, -w / 2, -h / 2, w, .42, .12); ctx.clip()
      ctx.strokeStyle = '#d39a514f'; ctx.lineWidth = .2
      for (let x = -w; x < w * 1.5; x += .72) { ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x + .55, -h / 2 + .42); ctx.stroke() }
      ctx.restore()
      ctx.fillStyle = '#b4aaa177'; ctx.font = '600 .6px "Manrope Variable", sans-serif'; ctx.textAlign = 'center'
      ctx.fillText('NO ENTRY', 0, .2)
      ctx.strokeStyle = '#c2bba278'; ctx.lineWidth = .08
      ctx.beginPath(); ctx.moveTo(-.8, -.55); ctx.lineTo(.8, -.55); ctx.stroke()
    } else {
      ctx.strokeStyle = '#c8ac665e'; ctx.lineWidth = .32
      for (let x = -w / 2 - h; x < w / 2 + h; x += 1.5) { ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x + h, h / 2); ctx.stroke() }
    }
    ctx.restore()
  }
  ctx.restore()
}

function drawParking(ctx: CanvasRenderingContext2D, game: Game) {
  const target = game.level.target
  if (!target) return
  if (game.level.id === 'quay') {
    const row = game.level.obstacles.filter(obstacle => obstacle.kind === 'car' && Math.abs(obstacle.y - target.y) < 1)
    for (const obstacle of row) parkingBay(ctx, obstacle, 3.55, 6.8, true)
    for (const x of [16.65, 24.45]) parkingBay(ctx, { x, y: target.y, angle: target.angle }, 3.55, 6.8)
  } else if (game.level.id === 'reverse') {
    const row = game.level.obstacles.filter(obstacle => obstacle.kind === 'car' && Math.abs(obstacle.y - target.y) < 1)
    for (const obstacle of row) parkingBay(ctx, obstacle, 3.6, 6.5, true)
  } else {
    // The target rectangle itself is the painted bay. The curb and aisle divider
    // remain outside it, so neither can be mistaken for the acceptance boundary.
    const f = forward(target.angle), r = { x: Math.cos(target.angle), y: Math.sin(target.angle) }
    const offset = target.length / 2
    const rear = { x: target.x - f.x * offset, y: target.y - f.y * offset }
    const front = { x: target.x + f.x * offset, y: target.y + f.y * offset }
    ctx.strokeStyle = '#d3d5c493'; ctx.lineWidth = .085
    ctx.beginPath(); ctx.moveTo(26, 5); ctx.lineTo(26, 29)
    for (const p of [rear, front]) {
      ctx.moveTo(p.x + r.x * target.width / 2, p.y + r.y * target.width / 2); ctx.lineTo(26, p.y)
      ctx.moveTo(p.x - r.x * target.width / 2, p.y - r.y * target.width / 2); ctx.lineTo(21, p.y)
    }
    ctx.stroke()
    ctx.strokeStyle = '#c5bd9b52'; ctx.lineWidth = .06; ctx.setLineDash([.25, .3])
    ctx.beginPath(); ctx.moveTo(19.8, 10); ctx.lineTo(19.8, 26); ctx.stroke(); ctx.setLineDash([])
  }
  // Road markings follow the driving aisle rather than crossing a marked bay.
  ctx.strokeStyle = '#d8d6c24f'; ctx.lineWidth = .075; ctx.setLineDash([.42, .68])
  ctx.beginPath()
  if (game.level.id === 'pocket') { ctx.moveTo(14.4, 5); ctx.lineTo(14.4, 29) }
  else { ctx.moveTo(14, 14.4); ctx.lineTo(14, 18.1); ctx.moveTo(14, 23.8); ctx.lineTo(14, 31.5) }
  ctx.stroke(); ctx.setLineDash([])
  ctx.save(); ctx.translate(game.level.id === 'pocket' ? 15 : 20.5, 21)
  ctx.strokeStyle = '#b7c1b331'; ctx.lineWidth = .18; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, -2); ctx.moveTo(-.7, -1.2); ctx.lineTo(0, -2); ctx.lineTo(.7, -1.2); ctx.stroke(); ctx.restore()
  const assessment = parkingAssessment(game.car, target, game.reverseDistance)
  ctx.save(); ctx.translate(target.x, target.y); ctx.rotate(target.angle)
  ctx.fillStyle = assessment.valid ? '#9ae6ce38' : '#8cddc51b'
  ctx.fillRect(-target.width / 2, -target.length / 2, target.width, target.length)
  ctx.strokeStyle = assessment.valid ? '#b8f0d9' : '#d8cfaa'; ctx.lineWidth = .12; ctx.setLineDash([.42, .22]); ctx.strokeRect(-target.width / 2, -target.length / 2, target.width, target.length); ctx.setLineDash([])
  ctx.fillStyle = '#e0e5d2'; ctx.font = '650 1.15px "Manrope Variable", sans-serif'; ctx.textAlign = 'center'
  ctx.save(); ctx.rotate(-target.angle); ctx.fillText('P', 0, .4); ctx.restore()
  ctx.strokeStyle = '#e0e5d2'; ctx.lineWidth = .11
  ctx.beginPath(); ctx.moveTo(-.4, -1.3); ctx.lineTo(0, -1.7); ctx.lineTo(.4, -1.3); ctx.stroke()
  ctx.restore()
}

function drawCourse(ctx: CanvasRenderingContext2D, game: Game) {
  const route = game.level.route
  if (!route) return
  const edge = (offset: number) => route.map((point, i) => {
    const before = route[(i - 1 + route.length) % route.length], after = route[(i + 1) % route.length]
    const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1
    return { x: point.x - dy / length * offset, y: point.y + dx / length * offset }
  })
  const half = (game.level.trackWidth ?? 6) / 2
  // Asphalt shoulders, lane edges and short rumble blocks show the shape and
  // usable width of the drift course at phone scale without adding colliders.
   line(ctx, edge(half + .55), true); ctx.strokeStyle = '#c3b17a50'; ctx.lineWidth = .68; ctx.lineJoin = 'round'; ctx.stroke()
  line(ctx, edge(-half - .55), true); ctx.stroke()
   line(ctx, route, true); ctx.lineJoin = 'round'; ctx.strokeStyle = '#c7c9b36b'; ctx.lineWidth = (game.level.trackWidth ?? 6) + .18; ctx.stroke()
   ctx.strokeStyle = '#343e40'; ctx.lineWidth = (game.level.trackWidth ?? 6) - .12; ctx.stroke()
   ctx.strokeStyle = '#e1dfc68a'; ctx.lineWidth = .11; ctx.setLineDash([.68, .72]); ctx.stroke(); ctx.setLineDash([])
  for (let i = 0; i < route.length; i += 4) {
    const a = route[i], b = route[(i + 1) % route.length], angle = Math.atan2(b.y - a.y, b.x - a.x)
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(angle)
    for (const side of [-1, 1]) {
       ctx.fillStyle = Math.floor(i / 4) % 2 ? '#cfb8789c' : '#d8d5c5a8'
      ctx.save(); ctx.translate(0, side * (half + .25))
      rounded(ctx, -.29, -.055, .58, .11, .025); ctx.fill(); ctx.restore()
    }
    ctx.restore()
  }
  // Direction arrows are painted into the lane at the existing authored route
  // samples; each points along the same course geometry used by the game.
  for (let i = 16; i < route.length; i += 32) {
    const a = route[i], b = route[(i + 2) % route.length]
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x))
    ctx.strokeStyle = '#d5d6bd78'; ctx.lineWidth = .13
    ctx.beginPath(); ctx.moveTo(-.5, -.4); ctx.lineTo(.2, 0); ctx.lineTo(-.5, .4); ctx.stroke(); ctx.restore()
  }
  const spawn = game.level.spawn
  ctx.save(); ctx.translate(spawn.x, spawn.y); ctx.rotate(spawn.angle)
  for (let x = -2.7; x < 2.7; x += .45) for (let y = -1; y < -.3; y += .35) {
    ctx.fillStyle = (Math.round(x / .45) + Math.round(y / .35)) % 2 === 0 ? '#c5c8b7a6' : '#141d21'
    ctx.fillRect(x, y, .45, .35)
  }
  ctx.restore()
  const next = game.level.gates?.[game.nextGate % 4]
  if (next) {
    ctx.strokeStyle = '#8cd2bd53'; ctx.lineWidth = .09; ctx.beginPath(); ctx.arc(next.x, next.y, 1.7, 0, Math.PI * 2); ctx.stroke()
  }
}

export function drawScene(canvas: HTMLCanvasElement, game: Game, effects: Effects, braking = false) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.round(rect.width * dpr), height = Math.round(rect.height * dpr)
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#202a2e'; ctx.fillRect(0, 0, rect.width, rect.height)
  const scale = Math.min(rect.width / WORLD.width, rect.height / WORLD.height)
  ctx.translate((rect.width - WORLD.width * scale) / 2, (rect.height - WORLD.height * scale) / 2); ctx.scale(scale, scale)
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, WORLD.width, WORLD.height); ctx.clip()
  const pattern = ctx.createPattern(texture(), 'repeat')
  if (pattern) { pattern.setTransform(new DOMMatrix().scale(.045)); ctx.fillStyle = pattern; ctx.fillRect(0, 0, WORLD.width, WORLD.height) }
  // Painted puddles and reflected warehouse light give the asphalt depth without a CSS overlay.
  for (const [x, y, w, h, rotate] of [[6, 20, 4, .8, -.4], [21, 30, 4.5, 1, .1], [18, 3, 4, .7, -.2], [3, 10, 1, 3, .3], [11, 15, 2.6, .6, -.3]]) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rotate); ctx.fillStyle = '#91b5bf06'; ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#8aacb50c'; ctx.lineWidth = .04
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-w * (.3 + i * .1), -.12 + i * .08); ctx.lineTo(w * (.65 - i * .1), -.12 + i * .08); ctx.stroke() }
    ctx.restore()
  }
  drawYardDetails(ctx, game)
  if (game.level.mode === 'parking') drawParking(ctx, game)
  else drawCourse(ctx, game)
  for (const track of effects.tracks) {
    ctx.strokeStyle = `rgba(5,10,12,${.75 * (1 - track.age / 24)})`; ctx.lineWidth = .14; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(track.a.x, track.a.y); ctx.lineTo(track.b.x, track.b.y); ctx.stroke()
  }
  for (const obstacle of game.level.obstacles) drawObstacle(ctx, obstacle)
  drawCar(ctx, game.car, '#d9e9df', game.car.steering, true, braking, game.car.gear === -1)
  for (const smoke of effects.smoke) {
    ctx.fillStyle = `rgba(170,189,184,${.14 * (1 - smoke.age / smoke.life)})`
    ctx.beginPath(); ctx.arc(smoke.x, smoke.y, smoke.size, 0, Math.PI * 2); ctx.fill()
  }
  if (game.hitFlash > 0 && !effects.reduced) {
    ctx.strokeStyle = `rgba(231,156,101,${game.hitFlash * 1.8})`; ctx.lineWidth = .14
    line(ctx, vehicleCorners(game.car), true); ctx.stroke()
  }
  ctx.restore()
}

// Exported only for the live instruments; speed is derived from the same velocity used by collisions.
export const speedKmh = (game: Game) => Math.hypot(game.car.vx, game.car.vy) * 3.6
export const footprint = { width: CAR.width, length: CAR.length }
