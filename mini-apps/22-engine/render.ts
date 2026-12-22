import { FINISHES } from './data'
import type { Build, EngineSpec, Performance, Telemetry } from './types'

type Paint = string | CanvasGradient
type Point = readonly [number, number]
type Palette = {
  cover: string; block: string; head: string; pistons: string; rods: string; crank: string; accents: string
  intake: string; turbo: string; hoses: string
  ink: string; cavity: string; steel: string; coolant: string; gasket: string
}

const TAU = Math.PI * 2
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const cycle = (value: number, length = TAU) => ((value % length) + length) % length
// Keep the whole assembly, including the purge plume and exhaust tip, in view while
// trimming the mostly empty margin in the original 1000 × 570 staging area.
const VIEW = { left: 25, top: 52, right: 1008, bottom: 550 }
const FOCUS_VIEWS = {
  inline: { left: 220, top: 137, right: 820, bottom: 535 },
  banked: { left: 115, top: 58, right: 885, bottom: 540 },
  rotary: { left: 150, top: 70, right: 860, bottom: 535 },
}
const mix = (color: string, other: string, amount: number): string => {
  const parse = (value: string) => {
    const hex = value.replace('#', '')
    return Number.parseInt(hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex.slice(0, 6), 16)
  }
  const a = parse(color), b = parse(other), t = clamp(amount)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return color
  return `rgb(${[16, 8, 0].map(shift => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t)).join(',')})`
}

/** All movement is sampled from simulation phase; the renderer owns no animation clock. */
export class EngineRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null
  private p!: Palette
  private state!: Telemetry
  private build!: Build
  private classic = false
  private reduced = false
  private phase = 0
  private heldPhase = 0
  private reducedPhase = 0
  private detailScale = 1
  private lastFrameKey: string | null = null
  private engineId = ''
  private active = false
  private disposed = false
  private readonly componentSvg = new Map<string, HTMLImageElement>()
  private lastBuildSignature = ''

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: true })
    if (!this.ctx) throw new Error('Canvas2D unavailable')
  }

  draw(engine: EngineSpec, build: Build, state: Telemetry, performance: Performance, _light: boolean, reduced: boolean): void {
    const c = this.ctx
    if (!c || this.disposed) return
    const bounds = this.canvas.getBoundingClientRect()
    const width = this.canvas.clientWidth || bounds.width || 1000
    const height = this.canvas.clientHeight || bounds.height || width * .57
    const dpr = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1))
    const pixelsX = Math.max(1, Math.round(width * dpr)), pixelsY = Math.max(1, Math.round(height * dpr))
    const rotaryLayout = engine.rotors > 0 || /rotary|wankel/i.test(engine.layout)
    const bankedLayout = !rotaryLayout && (engine.banks > 1 || /^v|^w|boxer|flat/i.test(engine.layout))
    const layoutKind = rotaryLayout ? 'rotary' : bankedLayout ? 'banked' : 'inline'
    const focused = width < 600
    const resized = this.canvas.width !== pixelsX || this.canvas.height !== pixelsY
    if (resized) {
      this.canvas.width = pixelsX
      this.canvas.height = pixelsY
    }
    this.state = state
    this.build = build
    this.classic = build.art === 'classic'
    const wasReduced = this.reduced
    this.reduced = reduced
    this.active = state.mode === 'running' || state.mode === 'cranking'
    if (engine.id !== this.engineId) {
      this.engineId = engine.id
      this.heldPhase = Number.isFinite(state.phase) ? state.phase : 0
      this.reducedPhase = this.heldPhase
    }
    if (this.active && Number.isFinite(state.phase)) this.heldPhase = state.phase
    if (reduced && !wasReduced) this.reducedPhase = this.heldPhase
    else if (!reduced) this.reducedPhase = this.heldPhase
    // Reduced motion freezes the mechanical pose at the transition point. Telemetry
    // and temperature can still update, but moving parts no longer chase simulation phase.
    this.phase = reduced ? this.reducedPhase : this.heldPhase
    this.p = this.palette(build)
    const buildSignature = JSON.stringify([build.parts, build.finishes, build.art])
    if (buildSignature !== this.lastBuildSignature) {
      this.lastBuildSignature = buildSignature
      this.lastFrameKey = null
    }

    const staticFrame = !this.active || state.paused || reduced
    if (staticFrame) {
      const phaseKey = reduced ? this.phase : state.phase
      // Exhaust material only changes perceptibly in broad temperature steps; the
      // quantized input prevents harmless sub-degree telemetry changes from repainting
      // this detailed scene on every animation frame in reduced-motion mode.
      const heatKey = Math.round(state.egt / 8)
    const frameKey = JSON.stringify([
        engine.id, engine.code, engine.layout, engine.cylinders, engine.banks, engine.rotors,
        build.art, build.finishes, build.parts, performance.induction,
        state.mode, state.paused, phaseKey, heatKey, state.nosActive,
        reduced ? 0 : state.boost, reduced ? 0 : state.flame, reduced ? 0 : state.purge,
        reduced,
      ])
      if (!resized && frameKey === this.lastFrameKey) return
      this.lastFrameKey = frameKey
    } else {
      this.lastFrameKey = null
    }
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, pixelsX, pixelsY)
    // Keep the full assembly on a wide bench; on a narrow canvas, focus the cutaway
    // instead of shrinking the pistons to make peripheral plumbing fit.
    const view = focused ? FOCUS_VIEWS[layoutKind] : VIEW
    const viewWidth = view.right - view.left, viewHeight = view.bottom - view.top
    const scale = Math.min(width / viewWidth, height / viewHeight)
    const x = (width - scale * viewWidth) / 2 - view.left * scale
    const y = (height - scale * viewHeight) / 2 - view.top * scale
    this.detailScale = scale * dpr
    c.setTransform(scale * dpr, 0, 0, scale * dpr, x * dpr, y * dpr)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.save()
    this.scene()
    if (!focused) this.cooling()
    const induction = this.induction(engine, performance)
    if (!focused) this.exhaust(induction, true)
    else this.focusedExhaustPort(layoutKind)
    if (rotaryLayout) this.rotary(engine)
    else if (bankedLayout) this.banked(engine)
    else this.inline(engine, focused)
    if (!focused) this.exhaust(induction, false)
    else this.focusedExhaustFlash(layoutKind)
    this.nitrous(focused)
    c.restore()
  }

  dispose(): void {
    this.disposed = true
    const c = this.ctx
    if (c) {
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    }
    this.lastFrameKey = null
  }

  private palette(build: Build): Palette {
    const defaults: Record<string, string> = {
      cover: '#b72f42', block: '#a9b3bb', head: '#c8d0d5', pistons: '#dfdac2', rods: '#a8afc1', crank: '#9ba6ac', accents: '#3b91ce',
      intake: '#c8d0d5', turbo: '#c8d0d5', hoses: '#263d4b',
    }
    const aliases: Record<string, string[]> = {
      cover: ['cover', 'valveCover', 'valve-cover', 'valve_cover', 'valve', 'covers'],
      block: ['block', 'engineBlock', 'engine-block'], head: ['head', 'heads', 'cylinderHead', 'cylinder-head'],
      pistons: ['pistons', 'piston'], rods: ['rods', 'rod', 'conrods', 'connectingRods'],
      crank: ['crank', 'crankshaft'], accents: ['accents', 'accent', 'details'],
      intake: ['intake', 'plenum', 'inlet'], turbo: ['turbo', 'turbos', 'turboHousings'], hoses: ['hoses', 'lines'],
    }
    const catalog = FINISHES as unknown as { id: string; color: string }[] | Record<string, { id?: string; color: string }>
    const finishes = Array.isArray(catalog) ? catalog : Object.entries(catalog).map(([id, finish]) => ({ ...finish, id: finish.id || id }))
    for (const [target, keys] of Object.entries(aliases)) {
      const id = keys.map(key => build.finishes[key]).find(Boolean)
      const finish = finishes.find(item => item.id === id)
      if (finish && id !== 'factory' && /^#[\da-f]{3,8}$/i.test(finish.color)) defaults[target] = finish.color
    }
    return {
      ...defaults,
      ink: this.classic ? '#25231f' : '#242e36', cavity: '#10171d',
      steel: this.classic ? '#b6b4a6' : '#c8d0d5', coolant: this.classic ? '#529e9d' : '#459cda', gasket: '#605340',
    } as Palette
  }

  private gradient(x: number, y: number, width: number, height: number, color: string): Paint {
    if (this.classic) return color
    const g = this.ctx!.createLinearGradient(x, y, x + width, y + height)
    g.addColorStop(0, mix(color, '#ffffff', .62))
    g.addColorStop(.14, mix(color, '#ffffff', .3))
    g.addColorStop(.36, mix(color, '#ffffff', .06))
    g.addColorStop(.61, color)
    g.addColorStop(.84, mix(color, '#000000', .22))
    g.addColorStop(1, mix(color, '#000000', .5))
    return g
  }

  private paint(fill: Paint | null, stroke: Paint | null = this.p.ink, width = 1.6): void {
    const c = this.ctx!
    if (fill) { c.fillStyle = fill; c.fill() }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = this.classic ? width * 1.22 : width; c.stroke() }
  }

  private rect(x: number, y: number, width: number, height: number, radius: number, fill: Paint | null, stroke: Paint | null = this.p.ink, line = 1.6): void {
    const c = this.ctx!
    this.roundedPath(x, y, width, height, radius)
    this.paint(fill, stroke, line)
  }

  private roundedPath(x: number, y: number, width: number, height: number, radius: number): void {
    const c = this.ctx!, r = Math.min(radius, width / 2, height / 2)
    c.beginPath()
    c.moveTo(x + r, y); c.lineTo(x + width - r, y); c.quadraticCurveTo(x + width, y, x + width, y + r)
    c.lineTo(x + width, y + height - r); c.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
    c.lineTo(x + r, y + height); c.quadraticCurveTo(x, y + height, x, y + height - r)
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath()
  }

  private polygon(points: readonly Point[], fill: Paint | null, stroke: Paint | null = this.p.ink, line = 1.2): void {
    const c = this.ctx!
    c.beginPath()
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
    c.closePath()
    this.paint(fill, stroke, line)
  }

  /** A shallow cast-metal housing with a top plane, a visible side wall and a soft cast shadow. */
  private extrudedRect(x: number, y: number, width: number, height: number, radius: number, color: string, depth = 20): void {
    const c = this.ctx!, rise = depth * .38
    c.save()
    c.shadowColor = 'rgba(0,0,0,.62)'
    c.shadowBlur = this.detailScale < .5 ? 11 : 22
    c.shadowOffsetX = depth * .42
    c.shadowOffsetY = depth * .68
    this.roundedPath(x, y, width, height, radius)
    c.fillStyle = 'rgba(0,0,0,.2)'
    c.fill()
    c.restore()

    this.rect(x + depth, y + rise, width, height, radius, mix(color, '#091116', .58), '#141d22', 1.2)
    this.polygon(
      [[x + radius, y], [x + width - radius, y], [x + width - radius + depth, y + rise], [x + radius + depth, y + rise]],
      this.gradient(x + radius, y, width - radius * 2, rise, mix(color, '#ffffff', .12)),
      mix(color, '#172128', .48), 1,
    )
    this.polygon(
      [
        [x + width - radius, y], [x + width, y + radius], [x + width, y + height - radius], [x + width - radius, y + height],
        [x + width - radius + depth, y + height + rise], [x + width + depth, y + height - radius + rise],
        [x + width + depth, y + radius + rise], [x + width - radius + depth, y + rise],
      ],
      this.gradient(x + width - radius, y, depth, height + rise, mix(color, '#000000', .34)),
      '#172128', 1.2,
    )
    this.rect(x - 1, y - 1, width + 2, height + 2, radius + 1, null, mix(color, '#f4f8fa', .44), 1)
    this.rect(x, y, width, height, radius, this.gradient(x, y, width, height * .32, color), '#1b252b', 1.8)
    c.save()
    this.roundedPath(x + .8, y + .8, width - 1.6, height - 1.6, radius)
    c.clip()
    const light = c.createRadialGradient(x + width * .16, y + height * .08, 1, x + width * .16, y + height * .08, Math.max(width, height) * .92)
    light.addColorStop(0, 'rgba(255,255,255,.19)')
    light.addColorStop(.36, 'rgba(255,255,255,.055)')
    light.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = light
    c.fillRect(x, y, width, height)
    c.restore()
    c.save(); c.globalAlpha = .9
    this.line([[x + radius + 3, y + 2], [x + width - radius - 3, y + 2]], mix(color, '#ffffff', .8), 1.5)
    this.line([[x + 2, y + radius + 3], [x + 2, y + height - radius - 3]], mix(color, '#ffffff', .4), 1)
    this.line([[x + radius + 6, y + height - 2], [x + width - radius - 6, y + height - 2]], '#05090c', 1.2)
    c.restore()
  }

  private circle(x: number, y: number, r: number, fill: Paint | null, stroke: Paint | null = this.p.ink, line = 1.5): void {
    this.ctx!.beginPath(); this.ctx!.arc(x, y, Math.max(.01, r), 0, TAU); this.paint(fill, stroke, line)
  }

  private line(points: readonly Point[], color: Paint, width = 2): void {
    const c = this.ctx!
    c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
    c.strokeStyle = color; c.lineWidth = width; c.stroke()
  }

  private bolt(x: number, y: number, radius = 3.5): void {
    // Sub-pixel fasteners turn into dark flecks on phones and cost a full path each.
    if (radius * this.detailScale < .8) return
    const c = this.ctx!
    c.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6, px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius
      if (i) c.lineTo(px, py); else c.moveTo(px, py)
    }
    c.closePath(); this.paint(this.gradient(x - radius, y - radius, radius * 1.4, radius * 1.7, '#798991'), '#111a20', 1)
    this.circle(x - radius * .18, y - radius * .2, Math.max(.45, radius * .23), 'rgba(241,246,243,.72)', null)
    this.line([[x - radius * .43, y + radius * .1], [x + radius * .4, y - radius * .05]], '#26333a', Math.max(.65, radius * .22))
  }

  private pipe(path: () => void, width: number, color: string, metal = true): void {
    const c = this.ctx!
    c.save(); c.shadowColor = 'rgba(0,0,0,.62)'; c.shadowBlur = Math.max(2, width * .28); c.shadowOffsetX = 1.2; c.shadowOffsetY = 2.4
    c.beginPath(); path(); c.lineWidth = width + 4; c.strokeStyle = this.p.ink; c.stroke(); c.restore()
    c.beginPath(); path(); c.lineWidth = width + 1; c.strokeStyle = mix(color, '#101820', .42); c.stroke()
    c.lineWidth = width; c.strokeStyle = color; c.stroke()
    if (!this.classic && metal && width * this.detailScale >= 3.5) {
      c.save(); c.translate(-1.5, -2.1); c.beginPath(); path()
      c.lineWidth = Math.max(1, width * .24); c.strokeStyle = mix(color, '#ffffff', .5); c.stroke(); c.restore()
    }
    if (!this.classic && metal && width * this.detailScale >= 8) {
      c.save(); c.translate(0, width * .28); c.beginPath(); path(); c.lineWidth = Math.max(1, width * .1); c.strokeStyle = 'rgba(8,15,20,.46)'; c.stroke(); c.restore()
    }
  }

  private clampRing(x: number, y: number, angle: number, width: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y); c.rotate(angle)
    this.rect(-3, -width / 2 - 2, 6, width + 4, 1, this.gradient(-3, 0, 6, 0, this.p.steel), '#43505a', .8)
    this.bolt(1, -width / 2 - 3, 2.2); c.restore()
  }

  private scene(): void {
    const c = this.ctx!
    if (!this.classic) {
      const wash = c.createRadialGradient(500, 280, 24, 500, 280, 520)
      wash.addColorStop(0, 'rgba(119,149,165,.12)')
      wash.addColorStop(.58, 'rgba(119,149,165,.035)')
      wash.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = wash
      c.fillRect(34, 70, 940, 464)

      // The faint work-plane marks echo the measured backdrop in the reference scene.
      c.save(); c.beginPath(); c.rect(38, 82, 924, 452); c.clip()
      c.strokeStyle = 'rgba(137,159,171,.04)'
      c.lineWidth = 1
      for (let x = 50; x < 962; x += 72) { c.beginPath(); c.moveTo(x, 82); c.lineTo(x, 534); c.stroke() }
      for (let y = 94; y < 534; y += 72) { c.beginPath(); c.moveTo(38, y); c.lineTo(962, y); c.stroke() }
      c.restore()

      const shadow = c.createRadialGradient(506, 493, 10, 506, 493, 410)
      shadow.addColorStop(0, 'rgba(0,0,0,.56)')
      shadow.addColorStop(.46, 'rgba(0,0,0,.28)')
      shadow.addColorStop(1, 'rgba(0,0,0,0)')
      c.save(); c.translate(0, 438); c.scale(1, .21)
      c.fillStyle = shadow; c.fillRect(40, -440, 920, 1000); c.restore()
    }
    this.line([[38, 540], [962, 540]], '#35414a', 1.2)
    for (let x = 52; x <= 948; x += 48) this.line([[x, 536], [x, 542]], '#46545e', .8)
  }

  private cooling(): void {
    const c = this.ctx!, x = 92, y = 243, w = 111, h = 235
    this.pipe(() => { c.moveTo(186, 261); c.bezierCurveTo(214, 262, 217, 226, 251, 227); c.lineTo(281, 227) }, 17, this.p.hoses, false)
    this.pipe(() => { c.moveTo(191, 460); c.bezierCurveTo(238, 470, 215, 419, 267, 429) }, 19, this.p.hoses, false)
    this.clampRing(211, 251, -.72, 17); this.clampRing(226, 451, -.9, 19)
    const radiatorUpgrade = this.build.parts.radiator
    const core = radiatorUpgrade !== 'stock' && !this.reduced ? this.svgImage('radiator-core') : undefined
    this.extrudedRect(x, y, w, h, 9, radiatorUpgrade === 'motorsport' ? '#76989a' : '#9caab0', 12)
    this.rect(x + 9, y + 14, w - 18, h - 28, 1, '#323d44', '#1c252c')
    if (core?.complete && core.naturalWidth) c.drawImage(core, x + 9, y + 15, w - 18, h - 28)
    const finStep = this.detailScale < .5 ? 10 : radiatorUpgrade === 'stock' ? 4 : 3
    const barStep = this.detailScale < .5 ? 16 : 8
    if (!core?.complete) for (let yy = y + 18; yy < y + h - 14; yy += finStep) this.line([[x + 11, yy], [x + w - 11, yy]], '#6b777d', 1)
    for (let xx = x + 13; xx < x + w - 10; xx += barStep) this.line([[xx, y + 15], [xx, y + h - 15]], '#424e56', 1)
    this.rect(x - 4, y - 5, w + 8, 15, 6, this.gradient(x, y - 5, 0, 15, '#c1cbd0'))
    this.rect(x - 4, y + h - 10, w + 8, 15, 6, this.gradient(x, y + h - 10, 0, 15, '#c1cbd0'))
    this.rect(x + w - 37, y - 15, 24, 13, 4, '#7d8a92')
    this.circle(x + w - 25, y - 16, 10, '#aeb9bd'); this.line([[x + w - 31, y - 16], [x + w - 19, y - 16]], '#e6eef1', 3)
    const spin = this.reduced || !this.active ? 0 : this.phase * .37
    const fanCount = radiatorUpgrade === 'stock' || this.detailScale < .55 ? 2 : 3
    for (let j = 0; j < fanCount; j++) this.fan(x + w / 2, y + (fanCount === 2 ? 61 + j * 110 : 43 + j * 74), fanCount === 2 ? 45 : 29, spin + j * .3)
    for (const yy of [y + 15, y + h - 14]) for (const xx of [x + 6, x + w - 6]) this.bolt(xx, yy, 3)
    this.rect(215, 325, 24, 67, 6, this.gradient(215, 325, 24, 0, '#52636b'))
    this.circle(227, 330, 8, this.p.accents); this.bolt(227, 330, 3)
    this.pipe(() => { c.moveTo(226, 390); c.lineTo(225, 413); c.bezierCurveTo(228, 427, 242, 422, 248, 414) }, 5, '#151e24', false)
  }

  private fan(x: number, y: number, r: number, angle: number): void {
    const c = this.ctx!
    this.circle(x, y, r + 3, '#11191e', '#11191e', 2)
    this.circle(x, y, r + 1, this.gradient(x - r, y - r, r * 2, r * 2, '#89969a'), '#c5cdce', 1.4)
    this.circle(x, y, r - 3, this.gradient(x - r, y - r, r * 2, r * 2, '#20272e'), '#151e23')
    c.save(); c.translate(x, y); c.rotate(angle)
    const blades = this.detailScale < .5 ? 5 : 7
    for (let i = 0; i < blades; i++) {
      c.rotate(TAU / blades); c.beginPath(); c.moveTo(5, -4)
      c.bezierCurveTo(21, -17, r - 2, -17, r - 5, -2)
      c.bezierCurveTo(r - 9, 10, 17, 12, 8, 6); c.closePath()
      this.paint(this.gradient(0, -15, r, 25, '#65737a'), '#1b252b', .8)
    }
    c.restore(); this.circle(x, y, 11, '#56616b'); this.bolt(x, y, 5)
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3
      this.line([[x + Math.cos(a) * 17, y + Math.sin(a) * 17], [x + Math.cos(a) * (r + 1), y + Math.sin(a) * (r + 1)]], '#111a21', 3)
    }
  }

  private inline(engine: EngineSpec, focused = false): void {
    const c = this.ctx!, n = Math.max(1, Math.min(12, engine.cylinders || 4))
    const x = n === 1 ? 355 : 263, w = n === 1 ? 300 : 493, step = (w - 34) / n
    const bore = Math.min(80, step - 10), crankY = 438, radius = 25, rod = 106
    const top = 268, bottom = 487
    this.mounts(x, w, bottom)
    this.extrudedRect(x - 5, top - 8, w + 10, bottom - top + 14, 17, this.p.block, 24)
    this.rect(x + 7, top + 3, w - 14, bottom - top - 12, 9, this.p.cavity, '#77848c', 1.2)
    this.rect(x + 12, 394, w - 24, 76, 17, '#1c262d', '#424e56', 1)
    this.rect(x + 4, top - 14, w - 8, 8, 3, this.gradient(x + 4, top - 14, 0, 8, '#d8e0e2'), '#29343b', 1)
    for (const px of [x + 18, x + w - 18]) {
      this.rect(px - 5, top + 22, 10, bottom - top - 42, 4, this.gradient(px - 5, top + 22, 10, 0, '#788991'), '#26333a', .8)
      this.line([[px - 1, top + 27], [px - 1, bottom - 25]], '#d5e0e4', .9)
    }
    const cavityTop = top + 3, cavityBottom = bottom - 9
    // The cut face follows the casting; hatching belongs only to exposed metal.
    for (let yy = top + 18; yy < bottom - 5; yy += 12) {
      this.line([[x - 2, yy], [x + 5, yy - 7]], mix(this.p.block, '#273844', .4), .8)
      this.line([[x + w - 5, yy], [x + w + 2, yy - 7]], mix(this.p.block, '#273844', .4), .8)
    }
    this.rect(x + 10, crankY - 9, w - 20, 18, 8, this.gradient(x, crankY - 9, 0, 18, this.p.crank), this.p.ink)
    const centers = Array.from({ length: n }, (_, i) => x + 17 + step * (i + .5))
    for (let i = 0; i < n; i++) {
      const cx = centers[i], theta = this.phase + this.firingOffset(i, n)
      const pinX = cx + radius * Math.sin(theta), pinY = crankY - radius * Math.cos(theta)
      const wristY = pinY - Math.sqrt(rod * rod - (pinX - cx) ** 2)
      this.sleeve(cx, top, bore, 126)
      this.chamber(cx - bore / 2 + 3, top + 2, bore - 6, Math.max(1, wristY - top - 26), theta, i)
      this.counterweight(cx, crankY, theta, radius)
      this.connectingRod(cx, wristY, pinX, pinY, Math.min(15, bore * .25))
      this.piston(cx, wristY, bore - 7, 46)
      this.circle(pinX, pinY, Math.min(11, bore * .2), this.gradient(pinX - 8, pinY - 8, 15, 15, this.p.rods), '#424b59', 1)
      if (this.build.parts.pistons !== 'stock') {
        this.line([[cx - bore * .3, wristY - 17], [cx + bore * .3, wristY - 17]], this.build.parts.pistons === 'billet' ? '#e5c27b' : '#d2dadd', 1)
      }
      this.bolt(cx, bottom - 7, 3)
    }
    // Polished section faces sit in front of the liners, framing the moving parts
    // as a real cut edge instead of another outline around the whole block.
    this.polygon([[x + 8, cavityTop + 8], [x + 16, cavityTop + 14], [x + 16, cavityBottom - 7], [x + 8, cavityBottom - 1]], this.gradient(x + 8, cavityTop, 8, 0, '#6d7b82'), '#1c262c', 1)
    this.polygon([[x + w - 16, cavityTop + 14], [x + w - 8, cavityTop + 8], [x + w - 8, cavityBottom - 1], [x + w - 16, cavityBottom - 7]], this.gradient(x + w - 16, cavityTop, 8, 0, '#37444a'), '#11191e', 1)
    this.line([[x + 9, cavityTop + 15], [x + 9, cavityBottom - 5]], '#d3dde0', 1.1)
    this.line([[x + w - 9, cavityTop + 15], [x + w - 9, cavityBottom - 5]], '#11191e', 1.1)
    this.head(x, 184, w, centers, step)
    this.sump(x + 6, bottom + 8, w - 12, 33)
    if (focused) this.compactIntake(x, w, centers, engine.code)
    else this.intake(x, w, centers, engine.code)
    this.timing(x - 19, 188, 438, .95)
    this.rect(x + w + 10, 369, 18, 111, 5, this.gradient(x + w + 10, 369, 18, 0, '#66727a'))
    for (let y = 376; y < 476; y += 7) this.line([[x + w + 11, y], [x + w + 26, y]], '#a9b6bc', 1)
    for (const xx of [x + 3, x + w - 3]) for (const yy of [top + 8, 390, bottom - 3]) this.bolt(xx, yy, 3.6)
    c.save(); c.globalAlpha = .7
    this.line([[x + 20, bottom - 1], [x + w - 20, bottom - 1]], '#ecf4f6', 1)
    c.restore()
  }

  private firingOffset(index: number, count: number): number {
    if (count === 4) return [0, Math.PI, Math.PI, 0][index % 4]
    if (count === 6) return [0, TAU / 3, -TAU / 3, -TAU / 3, TAU / 3, 0][index % 6]
    if (count === 3) return index * TAU / 3
    if (count === 2) return index * Math.PI
    return index * TAU / Math.max(1, count)
  }

  private sleeve(cx: number, y: number, width: number, height: number): void {
    const c = this.ctx!, left = cx - width / 2, right = cx + width / 2
    this.rect(left - 6, y - 4, width + 12, height + 8, 5, this.gradient(left - 6, y, width + 12, 0, mix(this.p.block, '#e1e6e6', .18)), '#101a20', 1.2)
    this.rect(left - 2, y + 3, width + 4, height - 3, 3, this.gradient(left - 2, y, width + 4, 0, mix(this.p.block, '#101820', .3)), '#293740', .7)
    this.rect(left, y, width, height, 1, '#0b1217', '#26333a', 1)
    const bore = c.createLinearGradient(left, y, right, y)
    bore.addColorStop(0, '#d5d9d3')
    bore.addColorStop(.07, '#56636a')
    bore.addColorStop(.16, '#111a20')
    bore.addColorStop(.78, '#0c1419')
    bore.addColorStop(.94, '#46535a')
    bore.addColorStop(1, '#c6ccc9')
    this.rect(left + 3, y + 6, width - 6, height - 7, 1, bore, '#111b20', .5)
    this.polygon([[left - 3, y + 1], [left + 2, y - 3], [right - 2, y - 3], [right + 3, y + 1], [right - 1, y + 6], [left + 1, y + 6]], this.gradient(left, y - 3, width, 0, '#d4d8d1'), '#27343a', 1)
    this.line([[left + 4, y + 3], [right - 4, y + 3]], '#f1f3ed', 1.3)
    this.line([[left + 4, y + 9], [left + 4, y + height - 8]], '#97a7ad', 1)
    this.line([[right - 4, y + 9], [right - 4, y + height - 8]], '#05090c', 1.4)
    for (const side of [-1, 1]) {
      const x = cx + side * (width / 2 + 4)
      this.line([[x, y + 7], [x, y + height - 9]], this.p.coolant, this.detailScale < .48 ? 2.4 : 3.2)
      if (this.detailScale >= .48) this.line([[x + side * 3, y + 7], [x + side * 3, y + height - 9]], '#99c7d9', .7)
    }
  }

  private chamber(x: number, y: number, width: number, height: number, theta: number, index: number): void {
    const c = this.ctx!
    if (!this.active || this.state.mode !== 'running' || height < 2) return
    const stroke = cycle(theta + (index % 2) * TAU, TAU * 2)
    let color: string, opacity: number
    if (stroke < Math.PI) { color = '#59b7ef'; opacity = .19 + .16 * Math.sin(stroke) }
    else if (stroke < TAU) { color = '#90a8c3'; opacity = .16 }
    else if (stroke < TAU + Math.PI) { color = this.state.nosActive ? '#b66dff' : '#ffb740'; opacity = .85 * (1 - (stroke - TAU) / Math.PI) + .1 }
    else { color = '#b87360'; opacity = .22 }
    c.save(); c.globalAlpha = opacity
    const g = c.createLinearGradient(0, y, 0, y + height)
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(20,28,33,0)')
    this.rect(x, y, width, height, 1, g, null)
    if (stroke > TAU && stroke < TAU + .7) {
      c.globalAlpha = .9 * (1 - (stroke - TAU) / .7)
      this.rect(x + 2, y + 1, width - 4, Math.min(height, 11), 3, this.state.nosActive ? '#edcaff' : '#fff0b9', null)
    }
    c.restore()
  }

  private piston(x: number, wristY: number, width: number, height: number): void {
    const y = wristY - height * .54, left = x - width / 2
    this.polygon([[left + 2, y + 3], [left + width + 2, y + 3], [left + width + 6, y + 7], [left + width + 6, y + height - 1], [left + width, y + height + 2], [left + 2, y + height - 2]], '#171d1e', '#080c0e', .8)
    this.rect(left, y, width, height, 4, this.gradient(left, y, width, 0, this.p.pistons), '#263035', 1.1)
    this.rect(left + 3, y + 2, width - 6, Math.max(4, height * .22), 2, this.gradient(left + 3, y + 2, width - 6, 0, mix(this.p.pistons, '#ffffff', .14)), '#747970', .65)
    this.line([[left + 4, y + 1], [left + width - 4, y + 1]], '#fff7df', 1.5)
    const rings = this.detailScale < .5 ? [7] : [5, 9, 13]
    for (const offset of rings) {
      this.line([[x - width / 2 + 1, y + offset], [x + width / 2 - 1, y + offset]], '#343938', 1.8)
      this.line([[x - width / 2 + 2, y + offset + 1.5], [x + width / 2 - 2, y + offset + 1.5]], '#c9ccbd', .6)
    }
    this.rect(x - width / 2 + 4, y + height - 9, width - 8, 5, 2, '#4b4c46', null)
    this.circle(x, wristY, Math.min(7, width * .15), this.gradient(x - 4, wristY - 5, 8, 8, '#dde0db'), '#606e78', .8)
    for (const side of [-1, 1]) this.circle(x + side * width * .32, y + height - 16, 1.3, '#72766e', null)
  }

  private connectingRod(x1: number, y1: number, x2: number, y2: number, width: number): void {
    const c = this.ctx!, length = Math.hypot(x2 - x1, y2 - y1)
    c.save(); c.translate(x1, y1); c.rotate(Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2)
    const shape = () => {
      c.beginPath(); c.moveTo(-width * .46, 0); c.lineTo(-width * .25, length - 15)
      c.quadraticCurveTo(-width * .95, length - 4, -width * .7, length + 5)
      c.lineTo(width * .7, length + 5); c.quadraticCurveTo(width * .95, length - 4, width * .25, length - 15)
      c.lineTo(width * .46, 0); c.closePath()
    }
    c.save(); c.translate(3, 4); shape(); c.fillStyle = '#10161a'; c.fill(); c.restore()
    shape()
    this.paint(this.gradient(-width / 2, 0, width, 0, this.p.rods), '#3c4652', 1.1)
    this.line([[0, 12], [0, length - 18]], mix(this.p.rods, '#ffffff', .48), width * .22)
    this.line([[-width * .25, 17], [-width * .16, length - 21]], '#5e6a7a', .7)
    this.bolt(-width * .48, length + 2, 2.3); this.bolt(width * .48, length + 2, 2.3)
    c.restore()
  }

  private counterweight(x: number, y: number, angle: number, radius: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y); c.rotate(angle)
    c.beginPath(); c.moveTo(-10, -radius - 8); c.quadraticCurveTo(-27, -7, -27, 14)
    c.quadraticCurveTo(-24, 27, 0, 29); c.quadraticCurveTo(24, 27, 27, 14)
    c.quadraticCurveTo(27, -7, 10, -radius - 8); c.closePath()
    this.paint(this.gradient(-23, 0, 46, 15, this.p.crank), '#414b53', 1.3)
    this.circle(0, 0, 11, this.gradient(-8, -8, 16, 16, this.p.crank), '#3b454e')
    c.restore()
  }

  private head(x: number, y: number, width: number, centers: number[], step: number): void {
    const c = this.ctx!
    this.extrudedRect(x - 1, y + 6, width + 2, 75, 9, this.p.head, 14)
    this.rect(x + 8, y + 14, width - 16, 59, 4, '#202a31', '#d1d9d9', 1)
    this.rect(x - 2, y + 79, width + 4, 5, 1, this.p.gasket, '#b6ab8e', .8)
    for (let i = 0; i < centers.length; i++) {
      const cx = centers[i], theta = this.phase + this.firingOffset(i, centers.length), spread = Math.min(24, step * .25)
      for (const side of [-1, 1]) {
        const stroke = cycle(theta + (i % 2) * TAU, TAU * 2)
        const valveOpen = side < 0 ? Math.max(0, Math.sin(stroke)) : Math.max(0, Math.sin(stroke - 3 * Math.PI))
        this.valve(cx + side * spread, y + 25, side * -.19, valveOpen * 5, Math.min(12, step * .17))
      }
      this.rect(cx - 3, y + 42, 6, 28, 1, '#d7dbd1', '#657078', .8)
      this.line([[cx, y + 69], [cx, y + 77]], '#a8a9a1', 2)
      this.bolt(cx, y + 80, 2.8)
    }
    // A shaft at the front and a second one behind it expose both cam profiles.
    for (const offset of [17, 43]) {
      this.rect(x + 10, y + offset, width - 20, 8, 3, this.gradient(x, y + offset, 0, 8, this.p.rods), '#444f5c', .9)
      for (let i = 0; i < centers.length; i++) {
        const theta = this.phase / 2 + this.firingOffset(i, centers.length) / 2 + offset * .055
        this.cam(centers[i] + (offset === 17 ? -9 : 9), y + offset + 4, theta, Math.min(10, step * .13))
      }
      for (let i = 0; i <= centers.length; i++) {
        const px = x + 13 + (width - 26) * i / centers.length
        this.rect(px - 4, y + offset - 3, 8, 14, 3, this.gradient(px - 4, y + offset - 3, 8, 0, '#a4a9b8'), '#4a5260', .8)
      }
    }
    this.cover(x - 5, y - 31, width + 10, 37, centers.length)
    for (let xx = x + 15; xx < x + width - 8; xx += 46) this.bolt(xx, y + 8, 3)
    c.save(); c.globalAlpha = .5
    this.line([[x + 13, y + 74], [x + width - 13, y + 74]], '#a2adb3', 1)
    c.restore()
  }

  private valve(x: number, y: number, angle: number, lift: number, size: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y); c.rotate(angle)
    this.rect(-4, -4, 8, 8, 2, '#d3d5ce', '#46535b', .8)
    this.line([[0, 1], [0, 47 + lift]], '#d5ddd9', 3)
    this.rect(-size * .55, 4, size * 1.1, 5, 1, '#7b8591')
    c.beginPath()
    const turns = Math.max(12, Math.min(48, Math.ceil((22 - lift) * this.detailScale * 3.2)))
    for (let i = 0; i <= turns; i++) {
      const t = i / turns, yy = 10 + t * (22 - lift), xx = Math.sin(t * TAU * 5) * size * .48
      if (i) c.lineTo(xx, yy); else c.moveTo(xx, yy)
    }
    c.strokeStyle = this.classic ? '#9c8761' : '#a69dc0'; c.lineWidth = 2.8; c.stroke()
    this.line([[-size * .58, 33 - lift], [size * .58, 33 - lift]], '#d1d0d9', 3)
    this.line([[-size * .7, 48 + lift], [size * .7, 48 + lift]], '#e1e4df', 3)
    c.restore()
  }

  private cam(x: number, y: number, angle: number, size: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y); c.rotate(angle)
    c.beginPath(); c.moveTo(-size * .65, 0)
    c.bezierCurveTo(-size, -size, size * .9, -size * 1.65, size * .8, -size * .2)
    c.bezierCurveTo(size, size * .8, -size * .7, size * .8, -size * .65, 0)
    this.paint(this.gradient(-size, -size, size * 2, size * 2, this.p.cover), '#414854', .8)
    this.circle(0, 0, size * .3, '#bac5ca', '#454d53', .6)
    c.restore()
  }

  private cover(x: number, y: number, width: number, height: number, count: number): void {
    const c = this.ctx!
    this.rect(x, y + 4, width, height, 13, '#30363a', '#101920', 1.4)
    c.beginPath(); c.moveTo(x + 16, y); c.lineTo(x + width - 20, y)
    c.bezierCurveTo(x + width + 2, y, x + width + 4, y + height - 1, x + width - 13, y + height - 1)
    c.lineTo(x + 12, y + height - 1); c.bezierCurveTo(x - 5, y + height - 1, x - 5, y + 2, x + 16, y)
    this.paint(this.gradient(x, y, 0, height, this.p.cover), '#59242d', 1.3)
    for (const offset of [7, 11]) this.line([[x + 24, y + offset], [x + width - 24, y + offset]], mix(this.p.cover, '#ffffff', .35), .8)
    for (let i = 0; i <= Math.min(8, count + 1); i++) this.bolt(x + 16 + (width - 32) * i / Math.min(8, count + 1), y + height - 7, 3)
    this.circle(x + width - 27, y + 19, 8, '#222b30', '#6e7778', 1)
    this.line([[x + width - 31, y + 19], [x + width - 23, y + 19]], '#9aabb3', 2)
  }

  private intake(x: number, width: number, centers: number[], code: string): void {
    const c = this.ctx!
    for (const cx of centers) {
      this.pipe(() => { c.moveTo(cx, 149); c.bezierCurveTo(cx, 165, cx - 12, 155, cx - 11, 184) }, 17, this.p.intake)
      this.rect(cx - 20, 174, 19, 6, 2, this.gradient(cx - 20, 174, 19, 0, '#b0b8bc'))
      this.pipe(() => { c.moveTo(cx + 8, 140); c.lineTo(cx + 8, 150); c.lineTo(cx + 1, 157) }, 4, '#d4ad7a')
      this.rect(cx + 3, 148, 8, 12, 2, '#3f9b78', '#263b31', .8)
      this.line([[cx + 5, 150], [cx + 11, 140]], '#1e2327', 2)
    }
    this.pipe(() => { c.moveTo(x + 3, 143); c.lineTo(x + width - 7, 143) }, 5, '#67a37f')
    this.rect(x + 8, 97, width - 16, 43, 20, this.gradient(x, 97, 0, 43, this.p.intake), '#68747c', 1.7)
    this.line([[x + 30, 103], [x + width - 32, 103]], '#f0f6f4', 1.5)
    this.rect(x + 4, 98, 16, 41, 6, this.gradient(x, 98, 16, 0, '#7c9099'))
    this.code(code, x + width / 2, 124, 15)
    this.pipe(() => { c.moveTo(x + 12, 119); c.lineTo(226, 119); c.bezierCurveTo(219, 119, 214, 108, 203, 108) }, 27, this.p.steel)
    this.rect(103, 86, 107, 43, 7, this.gradient(103, 86, 0, 43, this.p.accents))
    for (let xx = 111; xx < 205; xx += 8) this.rect(xx, 88, 4, 39, 2, mix(this.p.accents, '#ffffff', .3), '#25445a', .6)
    this.rect(97, 82, 12, 50, 5, this.gradient(97, 82, 12, 0, this.p.steel))
    this.rect(205, 82, 12, 50, 5, this.gradient(205, 82, 12, 0, this.p.steel))
    this.pipe(() => { c.moveTo(220, 89); c.lineTo(727, 89); c.bezierCurveTo(782, 89, 785, 121, 785, 161); c.lineTo(785, 201) }, 13, this.p.steel)
    this.clampRing(369, 89, 0, 13); this.clampRing(784, 166, Math.PI / 2, 13)
  }

  private compactIntake(x: number, width: number, centers: number[], code: string): void {
    const c = this.ctx!, left = x + 28, top = 143, bodyWidth = width - 56
    const itb = this.build.parts.intake === 'itb'
    this.extrudedRect(left, top, bodyWidth, 27, 13, itb ? '#739ca6' : this.p.intake, 7)
    this.rect(left + 9, top + 5, bodyWidth - 18, 15, 8, this.gradient(left + 9, top + 5, bodyWidth - 18, 0, itb ? '#739ca6' : this.p.intake), '#59656a', .8)
    this.code(itb ? 'ITB · ' + code : code, x + width / 2, top + 13, 11)
    for (const cx of centers) {
      this.pipe(() => { c.moveTo(cx, top + 25); c.lineTo(cx, 184) }, 11, this.p.intake)
      this.rect(cx - 8, top + 23, 16, 5, 2, this.gradient(cx - 8, top + 23, 16, 0, this.p.steel), '#343e42', .7)
      if (itb) { this.rect(cx - 8, top + 7, 16, 8, 3, this.gradient(cx - 8, top + 7, 16, 0, '#d5ad60'), '#343e42', .8); this.line([[cx, top + 7], [cx, top + 14]], '#162228', 1.2) }
    }
  }

  private code(code: string, x: number, y: number, size = 13): void {
    const c = this.ctx!
    // Engine identifiers are content; surrounding UI owns all translated labels.
    const safe = code.replace(/[^\p{L}\p{N} ._+\-/]/gu, '').slice(0, 22)
    c.save(); c.font = `700 ${size}px Manrope, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillStyle = mix(this.p.cover, '#000000', .2); c.fillText(safe, x + .6, y + .6)
    c.fillStyle = this.classic ? '#3a3730' : '#56626a'; c.fillText(safe, x, y); c.restore()
  }

  private sump(x: number, y: number, width: number, height: number): void {
    const c = this.ctx!
    this.rect(x - 3, y - 5, width + 6, height + 8, 9, this.gradient(x, y, 0, height, '#849199'))
    this.rect(x + 5, y, width - 10, height - 3, 7, '#222b30', '#454c50', 1)
    c.save(); c.beginPath(); c.rect(x + 7, y + 2, width - 14, height - 7); c.clip()
    const oilY = y + height * .43
    c.beginPath(); c.moveTo(x + 7, oilY)
    for (let i = 0; i <= 24; i++) {
      const xx = x + 7 + (width - 14) * i / 24
      c.lineTo(xx, oilY + (this.active && !this.reduced ? Math.sin(i * .8 + this.phase) * 1.4 : 0))
    }
    c.lineTo(x + width - 7, y + height); c.lineTo(x + 7, y + height); c.closePath()
    this.paint(this.gradient(x, oilY, 0, height * .65, '#c28a21'), null)
    if (this.active && !this.reduced) for (let i = 0; i < 5; i++) {
      const xx = x + 18 + cycle(this.phase * (2 + i) + i * 77, Math.max(1, width - 36))
      this.circle(xx, oilY + 4 + i % 3 * 3, .9, '#e4b752', null)
    }
    c.restore()
    for (let i = 0; i < 7; i++) this.bolt(x + 13 + (width - 26) * i / 6, y - 3, 2.6)
    this.bolt(x + width - 30, y + height + 3, 4)
  }

  private mounts(x: number, width: number, bottom: number): void {
    for (const xx of [x + 17, x + width - 50]) {
      this.rect(xx, bottom - 12, 34, 37, 4, '#5b6870')
      const c = this.ctx!
      c.save(); c.shadowColor = 'rgba(0,0,0,.62)'; c.shadowBlur = this.detailScale < .5 ? 7 : 13; c.shadowOffsetX = 4; c.shadowOffsetY = 6
      this.rect(xx - 9, bottom + 17, 52, 12, 4, '#252d31', '#5d6970', 1)
      c.restore()
      this.bolt(xx - 1, bottom + 23, 3); this.bolt(xx + 34, bottom + 23, 3)
    }
  }

  private timing(x: number, top: number, bottom: number, scale: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, top); c.scale(scale, scale)
    const lower = (bottom - top) / scale
    this.rect(-28, -26, 57, lower + 52, 20, this.gradient(-28, 0, 57, 0, '#4a5359'), '#1f282e', 1.5)
    const belt = () => {
      c.moveTo(-21, 1); c.bezierCurveTo(-23, -32, 23, -32, 23, 1)
      c.lineTo(21, lower); c.bezierCurveTo(21, lower + 31, -21, lower + 31, -21, lower)
      c.lineTo(-21, 1)
    }
    c.beginPath(); belt(); c.lineWidth = 7; c.strokeStyle = '#141d23'; c.stroke()
    c.save(); c.setLineDash([2, 4]); c.lineDashOffset = this.phase * 14
    c.beginPath(); belt(); c.lineWidth = 3; c.strokeStyle = '#657078'; c.stroke(); c.restore()
    this.pulley(0, 0, 23, this.phase / 2, this.p.cover)
    this.pulley(0, lower, 24, this.phase, this.p.crank)
    this.pulley(14, lower * .55, 12, -this.phase * 2, '#6d7b84')
    c.restore()
  }

  private pulley(x: number, y: number, r: number, angle: number, color: string): void {
    const c = this.ctx!
    this.circle(x, y, r + 2, '#263139', '#9ba7ab', 1)
    this.circle(x, y, r - 1, this.gradient(x - r, y - r, r * 2, r * 2, color), '#252e36', 1.2)
    c.save(); c.translate(x, y); c.rotate(angle)
    for (let i = 0; i < 10; i++) {
      c.rotate(TAU / 10)
      this.line([[r * .37, 0], [r * .77, 0]], '#28323a', Math.max(2, r * .13))
      if (r > 22) this.line([[r * .38, -1], [r * .76, -1]], mix(color, '#ffffff', .3), .7)
    }
    c.restore(); this.circle(x, y, r * .25, this.gradient(x, y - r * .2, 0, r * .4, '#c2cbd1'), '#3a4752')
    this.bolt(x, y, Math.max(2, r * .13))
  }

  private banked(engine: EngineSpec): void {
    const c = this.ctx!, banks = engine.banks > 2 ? 4 : 2
    const n = Math.max(1, Math.min(8, Math.ceil(engine.cylinders / banks)))
    const flat = /boxer|flat|^h\d/i.test(engine.layout)
    const angle = flat ? 1.06 : .57
    const start = banks === 4 ? 390 : 375, span = banks === 4 ? 190 : 236, spacing = n > 1 ? span / (n - 1) : 0
    this.mounts(290, 454, 482)
    // Each bank has its own cylinder axis. Both rods terminate on the same crankpin.
    for (let bank = 0; bank < banks; bank++) {
      const bankAngle = banks === 4 ? [-.85, -.29, .29, .85][bank] : bank === 0 ? -angle : angle
      const count = Math.max(1, Math.floor(engine.cylinders / banks) + (bank < engine.cylinders % banks ? 1 : 0))
      const heads: Point[] = []
      for (let i = 0; i < Math.min(count, 8); i++) {
        const cx = start + (n > 1 ? spacing * i : span / 2), cy = 426 + i * 5
        const topX = cx + Math.sin(bankAngle) * 231, topY = cy - Math.cos(bankAngle) * 231
        heads.push([topX, topY])
      }
      if (!heads.length) continue
      const [firstX, firstY] = heads[0], [lastX, lastY] = heads[heads.length - 1]
      const face = () => {
        c.moveTo(firstX - 39, firstY - 56); c.lineTo(lastX + 39, lastY - 56)
        c.lineTo(start + (n > 1 ? spacing * (heads.length - 1) : span / 2) + 43, 459 + (heads.length - 1) * 5)
        c.lineTo(start + (n === 1 ? span / 2 : 0) - 43, 459); c.closePath()
      }
      c.save(); c.shadowColor = 'rgba(0,0,0,.68)'; c.shadowBlur = this.detailScale < .5 ? 11 : 22; c.shadowOffsetX = 12; c.shadowOffsetY = 15
      c.beginPath(); face(); c.fillStyle = 'rgba(0,0,0,.18)'; c.fill(); c.restore()
      c.save(); c.translate(20, 13); c.beginPath(); face(); c.fillStyle = mix(this.p.block, '#091116', .68); c.strokeStyle = '#141d22'; c.lineWidth = 1.5; c.fill(); c.stroke(); c.restore()
      c.beginPath(); face(); this.paint(this.gradient(firstX, firstY, 180, 160, this.p.block), '#3a4650', 2)
      c.save(); c.beginPath(); face(); c.clip()
      for (let i = 0; i < heads.length; i++) {
        const cx = start + (n > 1 ? spacing * i : span / 2), cy = 426 + i * 5
        c.save(); c.translate(cx, cy); c.rotate(bankAngle)
        const bore = Math.min(56, n > 4 || banks === 4 ? 40 : 56), theta = this.phase + this.firingOffset(i, n)
        const radius = 24, pinWorldX = radius * Math.sin(theta), pinWorldY = -radius * Math.cos(theta)
        // Transform the common world crankpin into this inclined bank's coordinates.
        const pinX = pinWorldX * Math.cos(bankAngle) + pinWorldY * Math.sin(bankAngle)
        const pinY = -pinWorldX * Math.sin(bankAngle) + pinWorldY * Math.cos(bankAngle)
        const rod = 128, wristY = pinY - Math.sqrt(rod * rod - pinX * pinX)
        this.sleeve(0, -216, bore, 130)
        this.chamber(-bore / 2 + 3, -214, bore - 6, Math.max(2, wristY + 214 - 23), theta + bank * TAU, i)
        this.connectingRod(0, wristY, pinX, pinY, 12)
      this.piston(0, wristY, bore - 7, 43)
        this.rect(-bore / 2 - 5, -239, bore + 10, 24, 4, this.gradient(-bore / 2, -239, bore, 0, this.p.head))
        this.valve(-11, -268, .15, this.active ? Math.max(0, Math.sin(theta / 2)) * 4 : 0, 8)
        this.valve(11, -268, -.15, this.active ? Math.max(0, -Math.sin(theta / 2)) * 4 : 0, 8)
        this.cam(-12, -265, theta / 2, 7); this.cam(12, -265, theta / 2 + 1.1, 7)
        c.restore()
      }
      c.restore()
      // The continuous cam carrier makes each inclined row readable as a bank.
      this.pipe(() => { c.moveTo(firstX - 25, firstY - 38); c.lineTo(lastX + 24, lastY - 38) }, 10, this.p.rods)
      const coverY = firstY - 64, slope = (lastY - firstY) / Math.max(1, lastX - firstX)
      c.save(); c.translate(firstX - 30, coverY); c.transform(1, slope, 0, 1, 0, 0)
      this.cover(0, 0, lastX - firstX + 60, 31, heads.length)
      c.restore()
      for (let i = 0; i < heads.length; i++) {
        const [hx, hy] = heads[i]
        this.pipe(() => { c.moveTo(440 + i * 24, 112); c.bezierCurveTo(440 + i * 24, 137, hx + (bank ? -12 : 12), hy - 90, hx, hy - 55) }, 12, this.p.intake)
        this.bolt(hx, hy + 21, 3)
      }
    }
    this.rect(331, 437, 345, 43, 16, this.gradient(331, 437, 0, 43, this.p.block), '#3b4850', 2)
    this.rect(341, 442, 325, 28, 10, this.p.cavity, '#74808a', 1)
    this.rect(346, 449, 315, 12, 4, this.gradient(346, 449, 0, 12, this.p.crank))
    for (let i = 0; i < n; i++) {
      const cx = start + (n > 1 ? spacing * i : span / 2), cy = 426 + i * 5
      this.counterweight(cx, cy, this.phase + this.firingOffset(i, n), 24)
      this.circle(cx + 24 * Math.sin(this.phase + this.firingOffset(i, n)), cy - 24 * Math.cos(this.phase + this.firingOffset(i, n)), 10, this.p.rods, '#34424c')
    }
    this.sump(336, 489, 333, 30)
    this.rect(351, 75, 297, 44, 20, this.gradient(351, 75, 0, 44, this.p.intake))
    this.code(engine.code, 502, 98, 14)
    this.pipe(() => { c.moveTo(351, 97); c.lineTo(252, 97); c.bezierCurveTo(224, 97, 229, 123, 212, 123) }, 27, this.p.steel)
    this.filter(191, 123, 31, -Math.PI / 2)
    this.pipe(() => { c.moveTo(649, 96); c.lineTo(739, 96); c.bezierCurveTo(785, 96, 787, 151, 787, 190) }, 13, this.p.steel)
    this.clampRing(696, 96, 0, 13)
    this.timing(292, 256, 449, .72)
    this.fuelRail(330, 670, 208, n)
  }

  private rotary(engine: EngineSpec): void {
    const c = this.ctx!, n = Math.max(1, Math.min(4, engine.rotors || 2))
    const total = 482, slot = total / n, radius = Math.min(92, slot * .43), e = radius * .15
    const cy = 331, start = 272
    this.mounts(274, 474, 467)
    this.extrudedRect(258, 208, 503, 273, 30, this.p.block, 24)
    for (let i = 0; i < 12; i++) this.line([[270, 226 + i * 20], [750, 226 + i * 20]], mix(this.p.block, '#000000', .2), 1)
    this.rect(269, 243, 481, 181, 14, this.p.cavity, '#667782', 1)
    this.rect(259, 440, 502, 30, 10, this.gradient(259, 440, 0, 30, this.p.head))
    this.rect(280, cy - 7, 458, 14, 4, this.gradient(280, cy - 7, 0, 14, this.p.crank))
    for (let i = 0; i < n; i++) {
      const cx = start + slot * (i + .5), theta = this.phase + i * Math.PI * 2 / n
      const housing = (extra = 0) => {
        c.beginPath()
        const segments = Math.min(120, Math.max(48, Math.ceil((radius + extra) * this.detailScale * 1.55)))
        for (let j = 0; j <= segments; j++) {
          const t = j / segments * TAU
          const x = cx + (radius + extra) * Math.cos(t) + e * Math.cos(3 * t)
          const y = cy + (radius + extra) * Math.sin(t) + e * Math.sin(3 * t)
          if (j) c.lineTo(x, y); else c.moveTo(x, y)
        }
        c.closePath()
      }
      c.save(); c.translate(7, 10); housing(16); c.fillStyle = 'rgba(0,0,0,.62)'; c.fill(); c.restore()
      housing(16); this.paint(this.gradient(cx - radius, cy - radius, radius * 2, radius * 2, mix(this.p.head, '#e4e7e4', .16)), '#27353d', 1.8)
      housing(10); this.paint(this.gradient(cx - radius, cy - radius, radius * 2, radius * 2, '#87949a'), '#d0d8d9', 1)
      housing(7); this.paint(null, this.p.coolant, 4)
      housing(2); this.paint('#10191f', '#c7c5aa', 1.6)
      const rx = cx + e * Math.cos(theta), ry = cy + e * Math.sin(theta)
      const vertices: Point[] = Array.from({ length: 3 }, (_, k) => [rx + radius * Math.cos(theta / 3 + k * TAU / 3), ry + radius * Math.sin(theta / 3 + k * TAU / 3)])
      if (this.active && this.state.mode === 'running') {
        c.save(); housing(); c.clip()
        for (let chamber = 0; chamber < 3; chamber++) {
          const a = theta / 3 + (chamber + .5) * TAU / 3
          const color = chamber === Math.floor(cycle(theta) / TAU * 3) ? (this.state.nosActive ? '#b165ed' : '#f0a646') : '#5598c0'
          c.beginPath(); c.moveTo(rx, ry); c.arc(rx, ry, radius * 1.6, a - 1.1, a + 1.1); c.closePath()
          c.globalAlpha = .3; this.paint(color, null)
        }
        c.restore()
      }
      const rotorPath = () => {
        c.beginPath()
        for (let k = 0; k < 3; k++) {
          const a = vertices[k], b = vertices[(k + 1) % 3], opposite = vertices[(k + 2) % 3]
          const startAngle = Math.atan2(a[1] - opposite[1], a[0] - opposite[0])
          const endAngle = Math.atan2(b[1] - opposite[1], b[0] - opposite[0])
          const delta = cycle(endAngle - startAngle + Math.PI) - Math.PI
          if (!k) c.moveTo(a[0], a[1])
          c.arc(opposite[0], opposite[1], Math.hypot(a[0] - opposite[0], a[1] - opposite[1]), startAngle, startAngle + delta, delta < 0)
        }
        c.closePath()
      }
      c.save(); c.translate(9, 11); rotorPath()
      c.fillStyle = mix(this.p.pistons, '#11191e', .58); c.strokeStyle = '#10171c'; c.lineWidth = 2
      c.fill(); c.stroke(); c.restore()
      rotorPath(); this.paint(this.gradient(rx - radius, ry - radius, radius * 1.3, radius * 1.6, mix(this.p.pistons, '#e5e2cc', .18)), '#222a2c', 2.5)
      c.save(); rotorPath(); c.clip()
      this.line([[rx - radius, ry - radius * .62], [rx + radius, ry - radius * .62]], 'rgba(255,255,255,.34)', 1.5)
      this.line([[rx - radius * .94, ry + radius * .66], [rx + radius * .94, ry + radius * .66]], 'rgba(8,14,18,.48)', 2)
      c.restore()
      for (const [vx, vy] of vertices) {
        this.circle(vx, vy, 3.3, '#ecebd8', '#5d655c', .9)
        const dx = vx - rx, dy = vy - ry
        c.save(); c.translate(rx + dx * .6, ry + dy * .6); c.rotate(Math.atan2(dy, dx))
        this.rect(-radius * .18, -radius * .08, radius * .32, radius * .16, radius * .08, '#68716f', '#5d645c', 1)
        c.restore()
      }
      this.circle(rx, ry, radius * .34, '#697477', '#424e56', 2)
      this.pulley(rx, ry, radius * .26, theta / 3, this.p.crank)
      this.circle(cx, cy, 8, this.gradient(cx - 6, cy - 6, 12, 12, this.p.rods), '#36454e')
      for (const side of [-1, 1]) {
        this.rect(cx + side * radius * .47 - 4, cy - radius * .91 - 14, 8, 20, 2, '#e4ddd0')
        this.line([[cx + side * radius * .47, cy - radius * .91 - 15], [cx + side * radius * .47, 174]], '#20272c', 3)
      }
      for (let j = 0; j < 8; j++) {
        const a = j * TAU / 8
        this.bolt(cx + (radius + 17 + e) * Math.cos(a), cy + (radius + 17 - e) * Math.sin(a), 3.3)
      }
      this.pipe(() => { c.moveTo(cx, 163); c.bezierCurveTo(cx - 10, 181, cx - radius * .6, 169, cx - radius * .65, 222) }, 18, this.p.intake)
    }
    this.cover(253, 174, 511, 32, n * 2)
    this.rect(272, 115, 472, 45, 20, this.gradient(272, 115, 0, 45, this.p.intake))
    this.code(engine.code, 508, 139, 15)
    this.pipe(() => { c.moveTo(275, 138); c.lineTo(220, 138); c.quadraticCurveTo(201, 137, 201, 111) }, 25, this.p.steel)
    this.filter(202, 94, 27, 0)
    this.pipe(() => { c.moveTo(742, 137); c.quadraticCurveTo(786, 136, 786, 189) }, 13, this.p.steel)
    this.sump(274, 489, 470, 31)
    this.timing(244, 256, 441, .67)
    this.fuelRail(302, 710, 203, n)
  }

  private fuelRail(left: number, right: number, y: number, count: number): void {
    const fuel = this.build.parts.fuelSystem
    if (!fuel || fuel === 'stock') return
    const color = fuel === 'flex' ? '#c58b3b' : fuel === '1000' ? '#4e9cb5' : '#6aa37d'
    const n = Math.max(2, Math.min(12, count))
    this.pipe(() => { const c = this.ctx!; c.moveTo(left, y); c.lineTo(right, y) }, fuel === '1000' ? 4 : 2.5, color, false)
    for (let i = 0; i < n; i++) {
      const x = left + (right - left) * i / Math.max(1, n - 1)
      this.rect(x - 3, y - 4, 6, 11, 2, this.gradient(x - 3, y - 4, 6, 0, color), '#233039', .7)
    }
  }

  private induction(engine: EngineSpec, performance: Performance): string {
    const installed = performance.induction?.toLowerCase() || engine.induction
    if (/compound/.test(installed)) return 'compound'
    if (/quad/.test(installed)) return 'quad'
    if (/twin|bi.?turbo/.test(installed)) return 'twin'
    if (/turbo|single/.test(installed)) return 'turbo'
    return 'na'
  }

  private exhaust(induction: string, behind: boolean): void {
    const c = this.ctx!, hot = clamp((this.state.egt - 450) / 650)
    const color = this.classic ? mix('#8b8172', '#d58e42', hot) : mix('#9692a6', '#f19b3e', hot * .9)
    if (behind) {
      // Four equal-length branches merge into a collector outside the cutaway.
      for (let i = 0; i < 4; i++) {
        const startX = 433 + i * 83
        this.pipe(() => { c.moveTo(startX, 258); c.bezierCurveTo(startX + 9, 277, 791 + i * 5, 220 + i * 13, 809, 292); c.quadraticCurveTo(819, 319, 826, 333) }, 13, color)
        this.clampRing(startX + 7, 260, .8, 13)
      }
      if (induction === 'na') {
        this.pipe(() => { c.moveTo(826, 333); c.bezierCurveTo(861, 364, 813, 455, 843, 498); c.quadraticCurveTo(855, 514, 903, 514) }, 26, color)
      } else {
        this.pipe(() => { c.moveTo(826, 333); c.quadraticCurveTo(864, 348, 847, 395); c.bezierCurveTo(843, 438, 811, 470, 838, 504); c.quadraticCurveTo(852, 515, 902, 515) }, 29, color)
        this.pipe(() => { c.moveTo(813, 251); c.bezierCurveTo(787, 245, 785, 207, 785, 185) }, 16, this.p.steel)
      }
      return
    }
    for (const [x, y, a] of [[840, 451, -1.16], [838, 483, -.73]] as const) this.clampRing(x, y, a, 28)
    this.rect(890, 500, 28, 29, 4, this.gradient(890, 500, 28, 0, '#867795'), '#3a3c49', 1)
    this.circle(921, 514, 17, this.gradient(906, 500, 30, 28, this.p.accents), '#3f4350', 1.5)
    this.circle(921, 514, 12, '#0e151b', '#938b93', 2)
    if (induction !== 'na') {
      const count = induction === 'quad' ? 4 : induction === 'twin' || induction === 'compound' ? 2 : 1
      const selectedTurboSize = this.build.parts.turbo
      const stockSize = count === 4 ? 34 : count === 2 ? 42 : 46
      const requestedScale = selectedTurboSize === '44mm' ? .74 : selectedTurboSize === '50mm' ? .84 : selectedTurboSize === '56mm' ? .92 : selectedTurboSize === '62mm' ? 1 : selectedTurboSize === '70mm' ? 1.06 : selectedTurboSize === '80mm' ? 1.12 : selectedTurboSize === '88mm' ? 1.18 : selectedTurboSize === '100mm' ? 1.24 : 1
      const sizeScale = Math.min(1.08, Math.max(.78, requestedScale))
      const turboSize = stockSize * sizeScale
      if (count === 4) {
        this.turbo(831, 215, 33 * sizeScale, color, 0)
        this.turbo(912, 220, 29 * sizeScale, color, .4)
        this.turbo(830, 353, 38 * sizeScale, color, .7)
        this.turbo(917, 347, 30 * sizeScale, color, 1.2)
        this.pipe(() => { c.moveTo(905, 247); c.bezierCurveTo(940, 260, 946, 298, 923, 321) }, 13, color)
      } else {
        this.turbo(842, 245, (count === 1 ? turboSize : 43) * (count === 1 ? 1 : sizeScale), color, 0)
        if (count === 2) this.turbo(844, 382, (induction === 'compound' ? 47 : 43) * sizeScale, color, .7)
        else this.pulley(843, 382, 32, this.phase * .6, color)
      }
      this.pipe(() => { c.moveTo(862, 195); c.bezierCurveTo(870, 171, 880, 161, 884, 140) }, 9, color)
      this.circle(884, 139, 5, '#0d151a', '#7f7f7b', 1)
      this.rect(804, 290, 22, 29, 6, this.gradient(804, 290, 22, 0, this.p.cover))
      this.pipe(() => { c.moveTo(815, 292); c.lineTo(817, 276) }, 5, '#aab1b0')
      this.pipe(() => { c.moveTo(815, 317); c.quadraticCurveTo(794, 351, 804, 369) }, 8, color)
      this.line([[822, 304], [856, 307], [865, 285]], '#8b9a9f', 2)
      this.filter(939, count === 4 ? 275 : 245, count === 4 ? 23 : 29, Math.PI / 2)
    } else {
      // Naturally aspirated builds retain the exhaust collector and an intake filter.
      this.pipe(() => { c.moveTo(785, 185); c.quadraticCurveTo(794, 173, 829, 172) }, 23, this.p.steel)
      this.filter(852, 172, 34, Math.PI / 2)
    }
    if (this.active && this.state.flame > 0) {
      this.flame(935, 514, 0, this.state.flame, false)
      this.flame(884, 134, -Math.PI / 2, this.state.flame * .7, true)
    }
  }

  private focusedExhaustPort(kind: 'inline' | 'banked' | 'rotary'): void {
    const c = this.ctx!, hot = clamp((this.state.egt - 450) / 650)
    const positions = {
      inline: [748, 790, 248],
      banked: [680, 842, 420],
      rotary: [758, 822, 367],
    } as const
    const [root, outlet, y] = positions[kind]
    const material = mix(this.p.steel, '#d58e42', hot * .72)
    this.pipe(() => { c.moveTo(root, y); c.lineTo(outlet, y) }, 14, material)
    this.clampRing(outlet - 9, y, Math.PI / 2, 14)
    this.circle(outlet, y, 7, '#273139', '#8d999e', 1)
    this.circle(outlet, y, 3.5, '#090f13', '#c3cbc9', .8)
  }

  private focusedExhaustFlash(kind: 'inline' | 'banked' | 'rotary'): void {
    if (!this.active || this.state.flame <= 0) return
    const outlets = { inline: [790, 248], banked: [842, 420], rotary: [822, 367] } as const
    const [x, y] = outlets[kind]
    this.flame(x + 1, y, 0, this.state.flame, true)
  }

  private turbo(x: number, y: number, r: number, color: string, offset: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y)
    const housing = this.svgImage('turbo-housing')
    if (housing?.complete && housing.naturalWidth) c.drawImage(housing, -r, -r, r * 2, r * 2)
    else {
      c.beginPath(); c.moveTo(-r * .9, -r * .19)
      c.bezierCurveTo(-r * 1.25, -r * 1.16, r * .23, -r * 1.5, r * .89, -r * .65)
      c.bezierCurveTo(r * 1.66, r * .29, r * .75, r * 1.3, -r * .17, r * 1.12)
      c.bezierCurveTo(-r * .88, r * .96, -r * 1.1, r * .46, -r * .9, -r * .19)
      this.paint(this.gradient(-r, -r, r * 2, r * 2, this.p.turbo), '#33424b', 2)
      this.rect(-r * .9, -r * 1.1, r * .72, r * .4, 5, this.gradient(-r, -r, r, 0, this.p.turbo))
    }
    this.circle(0, 0, r * .68, this.gradient(-r * .6, -r * .6, r, r, '#51606d'), '#1b262e', 1)
    c.save(); c.rotate(this.reduced || !this.active ? offset : this.phase * (1.6 + this.state.boost * .2) + offset)
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12); c.beginPath(); c.moveTo(r * .12, -1)
      c.quadraticCurveTo(r * .43, -r * .16, r * .61, -r * .08)
      c.lineTo(r * .59, r * .035); c.quadraticCurveTo(r * .35, r * .04, r * .12, 1); c.closePath()
      this.paint(this.classic ? '#c6c9bf' : '#d3dce0', '#8294a1', .5)
    }
    c.restore(); this.circle(0, 0, r * .2, this.gradient(-8, -8, 16, 16, '#c9d0d1'), '#3a4952', 1)
    this.bolt(0, 0, r * .1)
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; this.bolt(Math.cos(a) * r * .91, Math.sin(a) * r * .91, 2.2) }
    this.rect(-r * .66, r * .65, r * .33, r * .49, 4, this.gradient(-r, 0, r, r, color), '#4b4240', 1)
    c.restore()
  }

  private svgImage(name: string): HTMLImageElement | undefined {
    const found = this.componentSvg.get(name)
    if (found) return found
    if (typeof Image === 'undefined') return undefined
    const image = new Image()
    image.onload = () => { this.lastFrameKey = null }
    image.src = `/mini-apps/22-engine/assets/${name}.svg`
    this.componentSvg.set(name, image)
    return image
  }

  private filter(x: number, y: number, r: number, angle: number): void {
    const c = this.ctx!
    c.save(); c.translate(x, y); c.rotate(angle)
    const filter = this.svgImage('air-filter')
    if (filter?.complete && filter.naturalWidth) {
      c.drawImage(filter, -r * 1.65, -r * 1.15, r * 3.3, r * 2.3)
      c.restore()
      return
    }
    c.beginPath(); c.moveTo(-r * .72, r * .6); c.lineTo(-r, -r * .65)
    c.quadraticCurveTo(0, -r * .98, r, -r * .65); c.lineTo(r * .72, r * .6); c.closePath()
    this.paint(this.gradient(-r, 0, r * 2, 0, this.p.cover), '#4a2e30', 1.5)
    for (let i = -6; i <= 6; i++) this.line([[i * r * .13, -r * .63], [i * r * .1, r * .5]], mix(this.p.cover, i % 2 ? '#000000' : '#ffffff', .26), 2)
    this.rect(-r * .76, r * .5, r * 1.52, 8, 3, this.gradient(-r, 0, r * 2, 0, this.p.steel))
    this.rect(-r - 2, -r * .73, r * 2 + 4, 6, 2, this.gradient(-r, 0, r * 2, 0, this.p.steel))
    c.restore()
  }

  private flame(x: number, y: number, direction: number, intensity: number, small: boolean): void {
    if (this.reduced) return
    const c = this.ctx!, value = clamp(intensity), length = (small ? 37 : 51) * value
    if (length < .3) return
    c.save(); c.translate(x, y); c.rotate(direction)
    const flutter = 1 + Math.sin(this.phase * 4) * .12
    c.beginPath(); c.moveTo(0, -7 * value)
    c.bezierCurveTo(length * .2, -17 * value, length * .38, 4, length * flutter, -3 * value)
    c.bezierCurveTo(length * .58, 13 * value, length * .17, 15 * value, 0, 7 * value)
    c.closePath()
    const g = c.createLinearGradient(0, 0, length, 0)
    g.addColorStop(0, '#b7c7ff'); g.addColorStop(.22, '#9c77ed'); g.addColorStop(.55, '#ffd19b'); g.addColorStop(1, 'rgba(241,126,45,0)')
    this.paint(g, null)
    c.beginPath(); c.moveTo(0, -3); c.quadraticCurveTo(length * .4, -7, length * .62, 0); c.quadraticCurveTo(length * .2, 7, 0, 3); c.closePath()
    this.paint('#fff1d5', null); c.restore()
  }

  private nitrous(compact = false): void {
    const c = this.ctx!
    const hasKit = Object.entries(this.build.parts).some(([key, value]) => /nos|nitrous/i.test(key) && !/none|stock|off|^$/.test(value))
    if (!compact && (hasKit || this.state.nosActive || this.state.purge > 0)) {
      this.rect(49, 368, 29, 114, 13, this.gradient(49, 368, 29, 0, '#185fbb'), '#203a55', 1.6)
      this.rect(47, 404, 33, 25, 2, '#d7e0e2', '#7a8e97', .8)
      this.line([[54, 409], [72, 409]], '#4e6b85', 1.4)
      this.line([[54, 424], [72, 424]], '#4e6b85', 1.4)
      this.rect(55, 356, 16, 16, 3, '#b5a16d'); this.circle(63, 354, 7, this.p.cover)
      this.bolt(63, 354, 3)
      this.pipe(() => { c.moveTo(72, 360); c.bezierCurveTo(44, 321, 59, 178, 283, 160) }, 3, '#969da6')
    }
    // Purge always exits its own nozzle, independently of exhaust backfire.
    if (this.state.purge <= 0 || this.reduced) return
    const strength = clamp(this.state.purge), phase = this.phase
    this.pipe(() => { c.moveTo(271, 160); c.lineTo(272, 139); c.lineTo(280, 132) }, 4, this.p.steel)
    c.save()
    for (let i = 0; i < 20; i++) {
      const t = cycle(phase * .23 + i * .071, 1)
      c.globalAlpha = strength * (1 - t) * .38
      const x = 281 + t * 34 + Math.sin(i * 7.31) * t * 12
      const y = 131 - t * 68 + Math.cos(i * 2.7) * t * 8
      this.circle(x, y, 2 + t * 8, '#d2efff', null)
    }
    c.restore()
  }
}
