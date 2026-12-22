import { castRay, findRoute, hasLineOfSight, indexOf, type Direction, type Maze, type Point } from './engine'

export type Mark = Point & { type: 'arrow' | 'cross'; direction: Direction }
export type Scene = { maze: Maze; player: Point; marks: Mark[]; facing: Direction; complete: boolean }
const angles: Record<Direction, number> = { up: -Math.PI / 2, right: 0, down: Math.PI / 2, left: Math.PI }
const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }
const stone = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string) => {
  ctx.fillStyle = color
  ctx.fillRect(x, y, width, height)
}

function visibility(ctx: CanvasRenderingContext2D, maze: Maze, origin: Point, radius: number, surfaceDepth = .003) {
  const rays: number[] = []
  for (let i = 0; i < 180; i++) rays.push(i / 180 * Math.PI * 2)
  // Rays just before/after every nearby wall corner prevent light leaking through a diagonal gap.
  for (let y = Math.max(0, Math.floor(origin.y - radius)); y <= Math.min(maze.height, origin.y + radius); y++) {
    for (let x = Math.max(0, Math.floor(origin.x - radius)); x <= Math.min(maze.width, origin.x + radius); x++) {
      const a = Math.atan2(y - origin.y, x - origin.x)
      rays.push(...[a - .0001, a, a + .0001].map(value => (value + Math.PI * 2) % (Math.PI * 2)))
    }
  }
  rays.sort((a, b) => a - b)
  ctx.beginPath()
  rays.forEach((angle, i) => {
    const p = castRay(maze, origin, angle, radius)
    // Subpixel extension reveals the lit surface itself, without revealing anything behind a wall.
    const x = p.x + Math.cos(angle) * surfaceDepth, y = p.y + Math.sin(angle) * surfaceDepth
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
  })
  ctx.closePath(); ctx.clip()
}

export function renderScene(canvas: HTMLCanvasElement, scene: Scene, time: number, reduced: boolean) {
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (rect.width < 1 || rect.height < 1) return
  if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { maze, player, complete } = scene
  const w = rect.width, h = rect.height
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#0b0d0d'; ctx.fillRect(0, 0, w, h)
  const cell = complete ? Math.min((w - 32) / maze.width, (h - 32) / maze.height) : Math.max(42, Math.min(112, w / 6.2, h / 6.5))
  const origin = { x: player.x + .5, y: player.y + .5 }
  const center = complete ? { x: maze.width / 2, y: maze.height / 2 } : origin
  const ox = w / 2 - center.x * cell, oy = h / 2 - center.y * cell
  if (!complete) {
    // Draw four explicit bands around the map. The map rectangle is never touched,
    // keeping occluded cells exactly as dark as the maze renderer makes them.
    const mapRight = ox + maze.width * cell, mapBottom = oy + maze.height * cell
    const bands = [
      { x: 0, y: 0, width: w, height: Math.max(0, oy) },
      { x: 0, y: Math.max(0, mapBottom), width: w, height: Math.max(0, h - mapBottom) },
      { x: 0, y: Math.max(0, oy), width: Math.max(0, ox), height: Math.min(h, mapBottom) - Math.max(0, oy) },
      { x: Math.max(0, mapRight), y: Math.max(0, oy), width: Math.max(0, w - mapRight), height: Math.min(h, mapBottom) - Math.max(0, oy) },
    ]
    bands.forEach((band, bandIndex) => {
      if (band.width <= 0 || band.height <= 0) return
      ctx.save(); ctx.beginPath(); ctx.rect(band.x, band.y, band.width, band.height); ctx.clip()
      const centerX = band.x + band.width / 2, centerY = band.y + band.height / 2
      const haze = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.max(band.width, band.height) * .82)
      haze.addColorStop(0, 'rgba(58,59,52,.48)'); haze.addColorStop(.7, 'rgba(31,35,34,.3)'); haze.addColorStop(1, 'rgba(8,11,12,.08)')
      ctx.fillStyle = haze; ctx.fillRect(band.x, band.y, band.width, band.height)
      // Broad, broken silhouettes suggest close rock faces beyond the playable floor.
      for (let i = 0; i < 3; i++) {
        const cx = band.x + band.width * (.18 + i * .34)
        const cy = band.y + band.height * (.2 + hash(i, bandIndex) * .55)
        const rw = Math.max(12, band.width * (.12 + hash(i + 8, bandIndex) * .13))
        const rh = Math.max(30, band.height * (.17 + hash(i + 3, bandIndex) * .2))
        ctx.globalAlpha = .16 + hash(i, bandIndex + 4) * .08
        ctx.fillStyle = i % 2 ? '#343831' : '#292f2d'
        ctx.beginPath(); ctx.moveTo(cx - rw * .5, cy - rh * .42)
        ctx.lineTo(cx - rw * .38, cy - rh * .5); ctx.lineTo(cx + rw * .42, cy - rh * .44)
        ctx.lineTo(cx + rw * .5, cy + rh * .26); ctx.lineTo(cx + rw * .32, cy + rh * .5)
        ctx.lineTo(cx - rw * .46, cy + rh * .43); ctx.closePath(); ctx.fill()
        ctx.globalAlpha *= .7; ctx.strokeStyle = '#77786b'; ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.moveTo(cx - rw * .34, cy - rh * .37); ctx.lineTo(cx + rw * .31, cy - rh * .33); ctx.stroke()
      }
      for (let i = 0; i < 4; i++) {
        const y = band.y + band.height * (.2 + i * .22) + Math.sin(i * 2.1 + bandIndex) * 7
        ctx.globalAlpha = .055 + (i % 2) * .018
        ctx.strokeStyle = i % 2 ? '#8a8c83' : '#84694c'
        ctx.lineWidth = 10 + (i % 3) * 8
        ctx.filter = `blur(${8 + i % 3 * 3}px)`
        ctx.beginPath(); ctx.moveTo(band.x - 10, y)
        ctx.bezierCurveTo(band.x + band.width * .25, y - 16, band.x + band.width * .7, y + 18, band.x + band.width + 10, y - 6)
        ctx.stroke()
      }
      ctx.filter = 'none'
      for (let i = 0; i < 10; i++) {
        const x = band.x + hash(i * 17 + maze.seed % 71, bandIndex * 3) * band.width
        const y = band.y + hash(i * 7, i * 23 + maze.seed % 97 + bandIndex) * band.height
        ctx.globalAlpha = .055 + hash(i, 13) * .04; ctx.fillStyle = i % 4 ? '#8b9088' : '#9a7049'
        ctx.beginPath(); ctx.ellipse(x, y, 1.5 + hash(i, 9) * 2, 3 + hash(i, 11) * 4, hash(i, 31), 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
    })
    ctx.globalAlpha = 1
  }
  ctx.save(); ctx.translate(ox, oy); ctx.scale(cell, cell)
  const radius = 6.2
  if (!complete) {
    // Light the face of the first wall hit, separately from floor visibility.
    // The second clip confines this thin surface band to SOLID cells: no floor behind a corner is revealed.
    ctx.save(); visibility(ctx, maze, origin, radius, .38)
    ctx.beginPath()
    for (let y = Math.max(0, Math.floor(origin.y - radius - 1)); y < Math.min(maze.height, origin.y + radius + 1); y++) for (let x = Math.max(0, Math.floor(origin.x - radius - 1)); x < Math.min(maze.width, origin.x + radius + 1); x++) if (maze.walls[y * maze.width + x]) ctx.rect(x, y, 1, 1)
    ctx.clip()
    for (let y = 0; y < maze.height; y++) for (let x = 0; x < maze.width; x++) if (maze.walls[y * maze.width + x]) {
      if (Math.hypot(x + .5 - origin.x, y + .5 - origin.y) > radius + 1) continue
      const n = hash(x + maze.seed % 99, y)
      const left = x + .025 + hash(x, y + 4) * .025, top = y + .035 + hash(x + 6, y) * .025
      const right = x + .965 - hash(x + 2, y) * .025, bottom = y + .965 - hash(x, y + 7) * .025
      // Broken courses and deep south/east joints give the exposed masonry a raised, hand-cut edge.
      ctx.fillStyle = '#111613'; ctx.fillRect(x, y, 1, 1)
      ctx.fillStyle = `rgb(${56 + n * 18},${58 + n * 16},${49 + n * 12})`
      ctx.beginPath(); ctx.moveTo(left + .06, top); ctx.lineTo(right - .04, top + .01); ctx.lineTo(right, top + .07)
      ctx.lineTo(right - .015, bottom - .06); ctx.lineTo(right - .09, bottom); ctx.lineTo(left + .04, bottom - .012)
      ctx.lineTo(left, bottom - .08); ctx.lineTo(left + .012, top + .08); ctx.closePath(); ctx.fill()
      ctx.fillStyle = `rgb(${34 + n * 9},${37 + n * 8},${32 + n * 7})`
      ctx.beginPath(); ctx.moveTo(right - .085, top + .075); ctx.lineTo(right, top + .075); ctx.lineTo(right - .015, bottom - .06); ctx.lineTo(right - .09, bottom); ctx.fill()
      ctx.beginPath(); ctx.moveTo(left + .04, bottom - .085); ctx.lineTo(right - .085, bottom - .06); ctx.lineTo(right - .09, bottom); ctx.lineTo(left + .04, bottom - .012); ctx.closePath(); ctx.fill()
      // Two offset stone courses, with a recessed mortar joint and chipped bevels.
      const split = .47 + hash(x + 21, y + 9) * .12
      const jointX = left + .42 + hash(x + 8, y + 13) * .22
      ctx.strokeStyle = '#171c18'; ctx.lineWidth = .035
      ctx.beginPath(); ctx.moveTo(left + .025, y + split); ctx.lineTo(right - .04, y + split + .015); ctx.moveTo(jointX, top + .04); ctx.lineTo(jointX - .025, y + split - .025); ctx.moveTo(left + .28, y + split + .04); ctx.lineTo(left + .28, bottom - .05); ctx.stroke()
      ctx.strokeStyle = `rgba(199,187,148,${.17 + n * .09})`; ctx.lineWidth = .012
      ctx.beginPath(); ctx.moveTo(left + .035, top + .025); ctx.lineTo(right - .055, top + .035); ctx.moveTo(left + .03, top + .05); ctx.lineTo(left + .025, y + split - .035); ctx.moveTo(jointX + .035, y + split + .035); ctx.lineTo(right - .12, y + split + .025); ctx.stroke()
      ctx.strokeStyle = 'rgba(12,16,13,.7)'; ctx.lineWidth = .018
      ctx.beginPath(); ctx.moveTo(left + .12, y + split - .12); ctx.lineTo(left + .19, y + split - .035); ctx.lineTo(left + .17, y + split + .035); ctx.moveTo(right - .28, top + .18); ctx.lineTo(right - .35, top + .27); ctx.lineTo(right - .29, top + .33); ctx.stroke()
      for (let k = 0; k < 9; k++) {
        const px = x + .1 + hash(x + k * 17, y) * .78, py = y + .1 + hash(y + k * 2, x) * .78
        ctx.globalAlpha = .1 + hash(k, x + y) * .13; ctx.fillStyle = k % 3 ? '#d0bf92' : '#111813'
        ctx.beginPath(); ctx.ellipse(px, py, .012 + hash(k, y) * .018, .008 + hash(x, k) * .014, hash(k, x) * 2, 0, Math.PI * 2); ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    const faceLight = ctx.createRadialGradient(origin.x, origin.y, .12, origin.x, origin.y, radius)
    faceLight.addColorStop(0, 'rgba(189,127,49,.34)'); faceLight.addColorStop(.34, 'rgba(56,54,39,.21)'); faceLight.addColorStop(.72, 'rgba(8,15,13,.63)'); faceLight.addColorStop(1, 'rgba(5,8,9,.98)')
    ctx.fillStyle = faceLight; ctx.fillRect(0, 0, maze.width, maze.height); ctx.restore()
    // Mineral streaks and damp runs are painted only onto wall cells inside the lit mask.
    ctx.save(); visibility(ctx, maze, origin, radius, .38)
    for (let y = Math.max(0, Math.floor(origin.y - radius)); y < Math.min(maze.height, origin.y + radius); y++) {
      for (let x = Math.max(0, Math.floor(origin.x - radius)); x < Math.min(maze.width, origin.x + radius); x++) {
        if (!maze.walls[y * maze.width + x] || Math.hypot(x + .5 - origin.x, y + .5 - origin.y) > radius) continue
        const stain = hash(x + maze.seed % 89, y + 41)
        if (stain < .58) continue
        ctx.globalAlpha = .07 + stain * .08
        ctx.strokeStyle = stain > .82 ? '#685143' : '#52605b'
        ctx.lineWidth = .018 + stain * .014
        const sx = x + .18 + hash(x + 7, y + 3) * .58
        const sy = y + .06 + hash(x + 2, y + 9) * .18
        ctx.beginPath(); ctx.moveTo(sx, sy)
        ctx.bezierCurveTo(sx + .04, sy + .18, sx - .05, sy + .32, sx + .02, sy + .48 + hash(x, y) * .25)
        ctx.stroke()
        if (stain > .9) {
          ctx.fillStyle = '#1a201d'; ctx.globalAlpha = .22
          ctx.beginPath(); ctx.ellipse(x + .28 + hash(x, y) * .42, y + .68, .12, .035, -.2, 0, Math.PI * 2); ctx.fill()
        }
      }
    }
    ctx.restore(); ctx.globalAlpha = 1
  }
  if (!complete) visibility(ctx, maze, origin, radius)
  ctx.fillStyle = '#343631'; ctx.fillRect(0, 0, maze.width, maze.height)
  for (let y = 0; y < maze.height; y++) for (let x = 0; x < maze.width; x++) {
    if (!complete && Math.hypot(x + .5 - origin.x, y + .5 - origin.y) > radius + 1) continue
    const n = hash(x + maze.seed % 99, y)
    if (maze.walls[y * maze.width + x]) {
      const inset = .025 + hash(x + 4, y + 6) * .025
      const edge = .11 + hash(x + 11, y + 3) * .09
      // Masonry blocks read as a thick corridor boundary, with an offset return at each course.
      stone(ctx, x, y, 1, 1, '#171b17')
      ctx.fillStyle = `rgb(${35 + n * 12},${37 + n * 11},${33 + n * 9})`
      ctx.beginPath(); ctx.moveTo(x + inset + .06, y + inset); ctx.lineTo(x + 1 - inset - .06, y + inset + .015); ctx.lineTo(x + 1 - inset, y + inset + .075)
      ctx.lineTo(x + 1 - inset - .02, y + 1 - inset - .10); ctx.lineTo(x + 1 - inset - .1, y + 1 - inset); ctx.lineTo(x + inset + .05, y + 1 - inset - .01)
      ctx.lineTo(x + inset, y + 1 - inset - .085); ctx.lineTo(x + inset + .02, y + inset + .07); ctx.closePath(); ctx.fill()
      // South and east faces fall into shadow, creating a shallow cut-stone relief.
      ctx.fillStyle = `rgb(${18 + n * 6},${21 + n * 6},${19 + n * 5})`
      ctx.beginPath(); ctx.moveTo(x + 1 - inset - edge, y + inset + .08); ctx.lineTo(x + 1 - inset, y + inset + .08); ctx.lineTo(x + 1 - inset - .02, y + 1 - inset - .10); ctx.lineTo(x + 1 - inset - edge, y + 1 - inset - .02); ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.moveTo(x + inset + .05, y + 1 - inset - edge); ctx.lineTo(x + 1 - inset - edge, y + 1 - inset - .10); ctx.lineTo(x + 1 - inset - .1, y + 1 - inset); ctx.lineTo(x + inset + .05, y + 1 - inset - .01); ctx.closePath(); ctx.fill()
      const seam = y + .48 + hash(x + 17, y + 2) * .1
      const courseJoint = x + .28 + hash(x + 8, y + 12) * .24
      ctx.strokeStyle = '#181d19'; ctx.lineWidth = .045
      ctx.beginPath(); ctx.moveTo(x + inset + .025, seam); ctx.lineTo(x + 1 - inset - .045, seam + .012); ctx.moveTo(courseJoint, y + inset + .035); ctx.lineTo(courseJoint + .035, seam - .035); ctx.moveTo(x + .68, seam + .035); ctx.lineTo(x + .66, y + 1 - inset - .05); ctx.stroke()
      ctx.strokeStyle = `rgba(165,158,128,${.25 + n * .08})`; ctx.lineWidth = .012
      ctx.beginPath(); ctx.moveTo(x + inset + .06, y + inset + .03); ctx.lineTo(x + 1 - inset - .1, y + inset + .045); ctx.moveTo(x + inset + .04, y + inset + .07); ctx.lineTo(x + inset + .035, seam - .04); ctx.moveTo(courseJoint + .04, seam + .04); ctx.lineTo(x + 1 - inset - .15, seam + .025); ctx.stroke()
      ctx.strokeStyle = 'rgba(13,17,14,.75)'; ctx.lineWidth = .02
      ctx.beginPath(); ctx.moveTo(x + .17 + n * .1, seam - .12); ctx.lineTo(x + .23 + n * .1, seam - .045); ctx.lineTo(x + .2 + n * .1, seam + .03); ctx.moveTo(x + .76, y + .16 + n * .1); ctx.lineTo(x + .69, y + .25 + n * .1); ctx.lineTo(x + .75, y + .3 + n * .1); ctx.stroke()
      for (let k = 0; k < 7; k++) {
        const px = x + inset + .12 + hash(x + k * 13, y) * .7, py = y + inset + .12 + hash(y + k * 3, x) * .7
        ctx.globalAlpha = .09 + hash(k, x + y) * .14; ctx.fillStyle = k % 2 ? '#c1b48c' : '#111612'
        ctx.beginPath(); ctx.ellipse(px, py, .013 + hash(x, k) * .018, .009 + hash(k, y) * .012, n * 2, 0, Math.PI * 2); ctx.fill()
      }
      ctx.globalAlpha = 1
    } else {
      // Floor joints follow staggered flagstone courses instead of a uniform square grid.
      ctx.fillStyle = `rgb(${39 + n * 16},${42 + n * 13},${37 + n * 11})`; ctx.fillRect(x, y, 1, 1)
      const course = ((x + y * 2) % 3 + 3) % 3
      const jointY = y + [.29, .66, .43][course] + (n - .5) * .045
      const jointX = x + .18 + hash(x + 9, y + 5) * .58
      ctx.strokeStyle = `rgba(20,25,21,${.48 + n * .12})`; ctx.lineWidth = .025
      ctx.beginPath(); ctx.moveTo(x + .035, jointY); ctx.lineTo(x + .97, jointY + (n - .5) * .045); ctx.moveTo(jointX, y + .025); ctx.lineTo(jointX + .035, jointY - .025); ctx.stroke()
      ctx.strokeStyle = `rgba(146,137,111,${.15 + n * .08})`; ctx.lineWidth = .01
      ctx.beginPath(); ctx.moveTo(x + .06, jointY - .035); ctx.lineTo(x + .95, jointY - .025); ctx.moveTo(jointX + .035, y + .06); ctx.lineTo(jointX + .065, jointY - .04); ctx.stroke()
      // Scuffed drag marks and worn corners are deliberately low contrast beneath the lamp.
      ctx.strokeStyle = 'rgba(17,23,18,.55)'; ctx.lineWidth = .012
      ctx.beginPath(); ctx.moveTo(x + .14 + n * .12, y + .52); ctx.lineTo(x + .2 + n * .12, y + .61); ctx.lineTo(x + .18 + n * .12, y + .7); ctx.moveTo(x + .63, y + .17 + n * .13); ctx.lineTo(x + .76, y + .21 + n * .13); ctx.stroke()
      for (let k = 0; k < 15; k++) {
        const px = x + .08 + hash(x * 3 + k, y) * .84, py = y + .08 + hash(y + k, x * 2) * .84
        ctx.fillStyle = k % 3 ? '#b1a98e' : '#121915'; ctx.globalAlpha = .08 + hash(k, x + y) * .14
        ctx.beginPath(); ctx.ellipse(px, py, .008 + hash(k, y) * .014, .006 + hash(x, k) * .012, hash(k, x) * 2, 0, Math.PI * 2); ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  }
  if (!complete) {
    const light = ctx.createRadialGradient(origin.x - .12, origin.y - .2, .06, origin.x, origin.y, radius)
    light.addColorStop(0, 'rgba(247,190,105,.52)'); light.addColorStop(.12, 'rgba(183,119,47,.34)')
    light.addColorStop(.34, 'rgba(62,62,46,.29)'); light.addColorStop(.68, 'rgba(11,19,17,.71)'); light.addColorStop(1, 'rgba(4,7,8,.995)')
    ctx.fillStyle = light; ctx.fillRect(0, 0, maze.width, maze.height)
    const watcher = maze.walls.flatMap((wall, i) => {
      if (wall) return []
      const x = i % maze.width, y = Math.floor(i / maze.width)
      const distance = Math.hypot(x + .5 - origin.x, y + .5 - origin.y)
      return distance > 2.2 && distance < radius - 1.2 && hasLineOfSight(maze, origin, { x: x + .5, y: y + .5 }, radius) ? [{ x, y, distance }] : []
    }).sort((a, b) => a.distance - b.distance)[0]
    if (watcher) {
      const sway = reduced ? 0 : Math.sin(time * 1.1 + maze.seed) * .018
      const wx = watcher.x + .5 + sway, wy = watcher.y + .5
      ctx.globalAlpha = .86
      ctx.fillStyle = '#111817'
      ctx.beginPath()
      ctx.moveTo(wx - .3, wy + .48); ctx.lineTo(wx - .26, wy + .02)
      ctx.quadraticCurveTo(wx - .28, wy - .1, wx - .16, wy - .19)
      ctx.lineTo(wx - .18, wy - .29); ctx.quadraticCurveTo(wx, wy - .48, wx + .18, wy - .28)
      ctx.lineTo(wx + .15, wy - .17); ctx.quadraticCurveTo(wx + .29, wy - .04, wx + .26, wy + .14)
      ctx.lineTo(wx + .32, wy + .48); ctx.closePath(); ctx.fill()
      ctx.globalAlpha = .92; ctx.strokeStyle = '#d1a96b'; ctx.lineWidth = .055
      ctx.beginPath(); ctx.moveTo(wx - .16, wy - .27); ctx.quadraticCurveTo(wx, wy - .44, wx + .16, wy - .27)
      ctx.moveTo(wx - .24, wy + .1); ctx.quadraticCurveTo(wx - .29, wy + .3, wx - .25, wy + .43); ctx.stroke()
      ctx.fillStyle = '#e5b874'; ctx.globalAlpha = .92
      ctx.beginPath(); ctx.ellipse(wx - .06, wy - .17, .022, .012, 0, 0, Math.PI * 2); ctx.ellipse(wx + .055, wy - .17, .022, .012, 0, 0, Math.PI * 2); ctx.fill()
      canvas.dataset.watcherCell = String(indexOf(maze, { x: watcher.x, y: watcher.y }))
      ctx.globalAlpha = 1
    }
  }
  if (complete) {
    ctx.strokeStyle = '#d9ab68'; ctx.lineWidth = .13; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
    ctx.beginPath(); findRoute(maze).forEach((p, i) => i ? ctx.lineTo(p.x + .5, p.y + .5) : ctx.moveTo(p.x + .5, p.y + .5)); ctx.stroke()
  }
  for (const mark of scene.marks) {
    if (!complete && !hasLineOfSight(maze, origin, { x: mark.x + .5, y: mark.y + .5 }, radius)) continue
    ctx.save(); ctx.translate(mark.x + .5, mark.y + .5)
    ctx.strokeStyle = '#a6e4ca'; ctx.shadowColor = '#69c49c'; ctx.shadowBlur = complete ? 0 : 9
    ctx.lineWidth = .06; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath()
    if (mark.type === 'cross') { ctx.moveTo(-.15, -.15); ctx.lineTo(.15, .15); ctx.moveTo(.15, -.15); ctx.lineTo(-.15, .15) }
    else { ctx.rotate(angles[mark.direction]); ctx.moveTo(-.2, 0); ctx.lineTo(.2, 0); ctx.moveTo(.03, -.16); ctx.lineTo(.2, 0); ctx.lineTo(.03, .16) }
    ctx.stroke(); ctx.restore()
  }
  const exitVisible = complete || hasLineOfSight(maze, origin, { x: maze.exit.x + .5, y: maze.exit.y + .5 }, radius)
  if (exitVisible) {
    const { x, y } = maze.exit
    ctx.save(); ctx.translate(x + .5, y + .5)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, .8)
    glow.addColorStop(0, 'rgba(161,227,203,.42)'); glow.addColorStop(1, 'rgba(118,212,176,0)')
    ctx.fillStyle = glow; ctx.fillRect(-.8, -.8, 1.6, 1.6)
    ctx.strokeStyle = '#b9ead5'; ctx.lineWidth = .06; ctx.beginPath(); ctx.moveTo(-.21, .25); ctx.lineTo(-.21, -.1)
    ctx.arc(0, -.1, .21, Math.PI, 0); ctx.lineTo(.21, .25); ctx.stroke()
    ctx.fillStyle = '#c9f9e2'; ctx.fillRect(-.03, .07, .06, .06); ctx.restore()
  }
  ctx.globalAlpha = 1
  // Dust is screen-space atmosphere and cannot reveal the maze's hidden geometry.
  if (!complete && !reduced) for (let i = 0; i < 16; i++) {
    const x = w / 2 + Math.sin(i * 29.4 + time * (.04 + i % 3 * .008)) * Math.min(w, h) * .28
    const y = h / 2 + Math.cos(i * 71.7 + time * (.06 + i % 4 * .006)) * Math.min(w, h) * .28
    ctx.globalAlpha = .045 + (Math.sin(time * .7 + i * 1.7) + 1) * .035
    ctx.fillStyle = i % 4 === 0 ? '#c49655' : '#89908a'; ctx.beginPath(); ctx.arc(x, y, 1 + i % 3, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalAlpha = 1
  // The carried lamp is detailed enough to read as an object at the canvas cell scale.
  ctx.save(); ctx.translate(origin.x, origin.y)
  ctx.fillStyle = 'rgba(4,7,5,.82)'; ctx.beginPath(); ctx.ellipse(.04, .22, .28, .13, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#3d3424'; ctx.beginPath(); ctx.ellipse(0, .17, .23, .075, 0, 0, Math.PI * 2); ctx.fill()
  ctx.rotate(angles[scene.facing] + Math.PI / 2)
  ctx.strokeStyle = '#a87937'; ctx.lineWidth = .042; ctx.beginPath(); ctx.arc(0, -.205, .105, Math.PI, 0); ctx.stroke()
  ctx.strokeStyle = '#d5ad68'; ctx.lineWidth = .022; ctx.beginPath(); ctx.arc(0, -.205, .075, Math.PI, 0); ctx.stroke()
  ctx.fillStyle = '#c09149'; ctx.fillRect(-.155, -.16, .31, .31)
  ctx.fillStyle = '#e0b866'; ctx.fillRect(-.115, -.125, .23, .245)
  ctx.fillStyle = '#34251c'; ctx.fillRect(-.078, -.104, .156, .202)
  const flameLean = reduced || complete ? 0 : Math.sin(time * 8.4 + maze.seed) * .018
  ctx.fillStyle = '#a94e2e'; ctx.beginPath(); ctx.moveTo(0, -.086); ctx.quadraticCurveTo(.09 + flameLean, .012, .035, .088); ctx.quadraticCurveTo(0, .125, -.045, .079); ctx.quadraticCurveTo(-.086 + flameLean, .02, 0, -.086); ctx.fill()
  ctx.fillStyle = '#f0a64d'; ctx.beginPath(); ctx.ellipse(-.018 + flameLean * .4, .025, .025, .07, -.2, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#f5d28a'; ctx.lineWidth = .022; ctx.strokeRect(-.155, -.16, .31, .31)
  ctx.fillStyle = '#80623a'; ctx.fillRect(-.18, .145, .36, .065)
  ctx.fillStyle = '#d0a65e'; ctx.fillRect(-.145, .21, .29, .035)
  ctx.restore(); ctx.restore()
  if (!complete) {
    const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .19, w / 2, h / 2, Math.max(w, h) * .7)
    vignette.addColorStop(0, 'rgba(7,10,9,0)'); vignette.addColorStop(1, 'rgba(7,10,9,.7)')
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h)
  }
  canvas.dataset.exitVisible = String(exitVisible)
  canvas.dataset.playerCell = String(indexOf(maze, player))
}
