import type { Build, EngineSpec, Performance, Telemetry } from './types'

const processorUrl = new URL('./audio-processor.js', import.meta.url).href

type Voice = { source: OscillatorNode; gain: GainNode }
type Graph = {
  master: GainNode; bus: GainNode; engine: AudioWorkletNode; exhaust: BiquadFilterNode
  intake: GainNode; turbo: Voice; turboAir: GainNode; hiss: GainNode; noise: AudioBuffer
}
type Snapshot = { id: string; running: boolean; paused: boolean; flame: boolean; shift: boolean; gear: number; rpm: number; throttle: number; boost: number }
const bounded = (value: number, low: number, high: number) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low

export class EngineAudio {
  private context: AudioContext | null = null
  private graph: Graph | null = null
  private nodes = new Set<AudioNode>()
  private worklets = new Set<AudioWorkletNode>()
  private sources = new Set<AudioScheduledSourceNode>()
  private hits = new Set<() => void>()
  private pending: Promise<boolean> | null = null
  private muted = true
  private disposed = false
  private previous: Snapshot | null = null
  private profile = ''
  private nextPop = 0
  private nextSurge = 0
  private suspendTimer: ReturnType<typeof setTimeout> | null = null

  get enabled(): boolean { return !this.disposed && !this.muted && this.context?.state === 'running' && this.graph !== null }

  async enable(): Promise<boolean> {
    if (this.disposed) return false
    this.muted = false
    if (this.suspendTimer !== null) { clearTimeout(this.suspendTimer); this.suspendTimer = null }
    if (this.pending) return this.pending
    const request = this.open()
    this.pending = request
    try { return await request } finally { if (this.pending === request) this.pending = null }
  }

  private async open(): Promise<boolean> {
    try {
      if (!this.context) {
        const Constructor = globalThis.AudioContext ?? (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Constructor) return false
        const ctx = new Constructor({ latencyHint: 'interactive' })
        this.context = ctx
        // Resume inside the user gesture, before fetching the worklet module.
        await ctx.resume()
        const graph = await this.createGraph(ctx)
        if (!graph || this.disposed || this.context !== ctx) { this.release(); return false }
        this.graph = graph
        this.profile = ''
      }
      const ctx = this.context
      await ctx.resume()
      if (this.disposed || this.context !== ctx) return false
      if (this.muted) { this.silence(); await ctx.suspend(); return false }
      return ctx.state === 'running'
    } catch { this.release(); return false }
  }

  setMuted(muted: boolean): void {
    if (this.disposed) return
    this.muted = muted
    if (muted) {
      this.silence()
      const ctx = this.context
      if (this.suspendTimer !== null) clearTimeout(this.suspendTimer)
      if (ctx && ctx.state !== 'closed') this.suspendTimer = setTimeout(() => {
        this.suspendTimer = null
        if (this.muted && this.context === ctx && ctx.state !== 'closed') void ctx.suspend().catch(() => {})
      }, 45)
    }
  }

  private keep<T extends AudioNode>(node: T): T { this.nodes.add(node); return node }

  private async createGraph(ctx: AudioContext): Promise<Graph | null> {
    await ctx.audioWorklet.addModule(processorUrl)
    if (this.disposed || this.context !== ctx || ctx.state === 'closed') return null
    const gain = (target: AudioNode, level = 0) => {
      const node = this.keep(ctx.createGain()); node.gain.value = level; node.connect(target); return node
    }
    const filter = (target: AudioNode, type: BiquadFilterType, hz: number, q = .65) => {
      const node = this.keep(ctx.createBiquadFilter())
      node.type = type; node.frequency.value = Math.min(hz, ctx.sampleRate * .45); node.Q.value = q
      node.connect(target); return node
    }
    const master = gain(ctx.destination)
    const limiter = this.keep(ctx.createDynamicsCompressor())
    limiter.threshold.value = -12; limiter.knee.value = 8; limiter.ratio.value = 4
    limiter.attack.value = .004; limiter.release.value = .12; limiter.connect(master)
    const bus = gain(limiter, .85)
    const shelf = filter(bus, 'highshelf', 1800); shelf.gain.value = -4
    const exhaust = filter(shelf, 'lowpass', 1500, .6)
    const engine = this.keep(new AudioWorkletNode(ctx, 'engine-combustion', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] }))
    this.worklets.add(engine)
    engine.connect(filter(exhaust, 'highpass', 38, .55))
    engine.onprocessorerror = () => { this.silence(); this.release() }
    const intake = gain(bus), intakeFilter = filter(filter(intake, 'lowpass', 1350), 'highpass', 260)
    const turboAir = gain(bus), turboFilter = filter(turboAir, 'bandpass', 1800, .45)
    const hiss = gain(bus), hissFilter = filter(hiss, 'bandpass', 2600, .45)
    const turboGain = gain(bus), turbo = this.keep(ctx.createOscillator())
    turbo.type = 'sine'; turbo.frequency.value = 900; turbo.connect(turboGain)
    this.sources.add(turbo); turbo.start()
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 2), ctx.sampleRate), data = noise.getChannelData(0)
    let seed = 4919
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; data[i] = (seed >>> 0) / 2147483648 - 1 }
    const source = this.keep(ctx.createBufferSource()); source.buffer = noise; source.loop = true
    source.connect(intakeFilter); source.connect(turboFilter); source.connect(hissFilter)
    this.sources.add(source); source.start()
    return { master, bus, engine, exhaust, intake, turbo: { source: turbo, gain: turboGain }, turboAir, hiss, noise }
  }

  private target(param: AudioParam, value: number, seconds = .045): void {
    const now = this.context!.currentTime
    param.cancelScheduledValues(now)
    param.setTargetAtTime(value, now, seconds)
  }

  update(engine: EngineSpec, build: Build, state: Telemetry, performance: Performance, dt: number): void {
    const throttle = bounded(state.throttle, 0, 1), boost = bounded(state.boost, 0, 5)
    const running = state.mode === 'running', cranking = state.mode === 'cranking'
    const rpm = bounded(state.rpm, 0, 30000)
    const current: Snapshot = { id: engine.id, running, paused: state.paused, flame: state.flame > .15,
      shift: state.shifting > 0, gear: state.gear, rpm, throttle, boost }
    const previous = this.previous; this.previous = current
    const ctx = this.context, g = this.graph
    if (!ctx || !g || !this.enabled) return
    if (state.paused) { this.silence(); return }
    const profile = `${engine.id}:${build.tune.idle}`
    if (this.profile !== profile) {
      const displacement = Number.parseFloat(engine.displacement)
      const litres = Number.isFinite(displacement) ? displacement / (/cc/i.test(engine.displacement) ? 1000 : 1) : 3
      g.engine.port.postMessage({ type: 'configure', cylinders: engine.cylinders, banks: engine.banks, rotors: engine.rotors,
        twoStroke: engine.bike && /2T|2[- ]?stroke/i.test(`${engine.layout} ${engine.code}`),
        diesel: engine.fuel === 'diesel', litres, idle: build.tune.idle })
      this.profile = profile
    }
    const parts = build.parts ?? {}, exhaust = parts.exhaust ?? 'stock', muffler = parts.muffler ?? 'stock'
    const openness = bounded((exhaust === 'straight' ? .65 : exhaust === 'titanium' ? .55 : exhaust === 'race' ? .45 : exhaust === 'catback' ? .3 : .12)
      + (muffler === 'delete' ? .35 : muffler === 'straight' ? .25 : muffler === 'resonator' ? .1 : 0), 0, 1)
    const revs = bounded(rpm / Math.max(1000, performance.redline || engine.redline), 0, 1.2)
    const control = (name: string, value: number, seconds?: number) => this.target(g.engine.parameters.get(name)!, value, seconds)
    control('rpm', rpm, .025)
    control('throttle', throttle * (current.shift ? .25 : 1), .025)
    control('combustion', running ? current.shift ? .4 : 1 : cranking ? .12 : 0, .025)
    control('starter', cranking ? 1 : 0, .02)
    control('roughness', parts.cams === 'race' ? .9 : engine.cylinders <= 2 ? .6 : engine.fuel === 'diesel' ? .45 : .18)
    control('openness', openness)
    this.target(g.exhaust.frequency, bounded((engine.fuel === 'diesel' ? 950 : engine.rotors ? 1500 : 1150) + revs * 900 + throttle * 650 + openness * 1100, 500, 4200), .08)
    this.target(g.intake.gain, running ? throttle ** 2 * (.018 + revs * .018) * (parts.intake === 'itb' ? 1.7 : 1) : 0, .08)
    const turbo = performance.induction !== 'na' && boost > .025 && running
    this.target(g.turbo.source.frequency, 820 + Math.sqrt(boost) * 560 + revs * 180, .16)
    this.target(g.turbo.gain.gain, turbo ? Math.min(.007, boost * .003) * throttle : 0, .18)
    this.target(g.turboAir.gain, turbo ? Math.min(.035, boost * .015) * throttle : 0, .14)
    this.target(g.hiss.gain, running && state.nosActive ? .025 : state.purge > 0 ? .045 * bounded(state.purge, 0, 1) : 0, .05)
    this.target(g.master.gain, running || cranking || state.purge > 0 ? .24 : 0, .035)
    if (previous?.id !== engine.id || !previous.running || previous.paused || !running) return
    const shift = (current.shift && !previous.shift) || current.gear !== previous.gear
    const lift = previous.throttle > .5 && throttle <= .5
    const overrun = current.flame && !previous.flame && previous.rpm > 3500 && throttle < .5
    if (overrun && openness > .35 && ctx.currentTime >= this.nextPop) {
      this.hit('pop', .035 + openness * .045)
      this.nextPop = ctx.currentTime + .35
    }
    if (performance.induction !== 'na' && previous.boost > .18 && ctx.currentTime >= this.nextSurge && (lift || shift)) {
      const bov = parts.bov ?? 'stock'
      this.hit('surge', Math.min(.09, previous.boost * .035) * (bov === 'stock' ? .4 : bov === 'dual' ? 1.1 : 1), bov === 'flutter')
      this.nextSurge = ctx.currentTime + .45
    }
  }

  private hit(kind: 'pop' | 'surge', level: number, flutter = false): void {
    const ctx = this.context!, g = this.graph!, now = ctx.currentTime
    const source = this.keep(ctx.createBufferSource()), filter = this.keep(ctx.createBiquadFilter()), gain = this.keep(ctx.createGain())
    const nodes: AudioNode[] = [source, filter, gain], sources: AudioScheduledSourceNode[] = [source]
    source.buffer = g.noise; source.connect(filter); filter.connect(gain); gain.connect(g.bus)
    const duration = kind === 'pop' ? .12 : flutter ? .32 : .22
    filter.type = kind === 'pop' ? 'lowpass' : 'bandpass'; filter.Q.value = .5
    filter.frequency.setValueAtTime(kind === 'pop' ? 650 : 2400, now)
    if (kind === 'surge') filter.frequency.exponentialRampToValueAtTime(700, now + duration)
    gain.gain.value = 0
    for (let i = 0; i < (flutter ? 4 : 1); i++) {
      const time = now + i * .06
      gain.gain.setTargetAtTime(level * .7 ** i, time, .004)
      gain.gain.setTargetAtTime(0, time + .014, kind === 'pop' ? .018 : flutter ? .012 : .04)
    }
    if (kind === 'pop') {
      const thump = this.keep(ctx.createOscillator()); thump.type = 'sine'
      thump.frequency.setValueAtTime(90, now); thump.frequency.setTargetAtTime(42, now, .025)
      thump.connect(gain); nodes.push(thump); sources.push(thump)
    }
    let cleaned = false
    const cleanup = () => {
      if (cleaned) return
      cleaned = true; this.hits.delete(cleanup)
      for (const item of sources) { item.onended = null; try { item.stop() } catch {} this.sources.delete(item) }
      for (const node of nodes) { node.disconnect(); this.nodes.delete(node) }
    }
    this.hits.add(cleanup); source.onended = cleanup
    for (const item of sources) { this.sources.add(item); item.start(now); item.stop(now + duration) }
  }

  private silence(): void {
    if (this.graph && this.context?.state !== 'closed') {
      const gain = this.graph.master.gain, now = this.context!.currentTime
      gain.cancelScheduledValues(now); gain.setTargetAtTime(0, now, .008)
    }
    for (const cleanup of [...this.hits]) cleanup()
  }

  private release(): void {
    if (this.suspendTimer !== null) { clearTimeout(this.suspendTimer); this.suspendTimer = null }
    this.silence()
    for (const worklet of this.worklets) {
      worklet.onprocessorerror = null
      try { worklet.port.postMessage({ type: 'dispose' }) } catch {}
      try { worklet.port.close() } catch {}
    }
    for (const source of this.sources) { source.onended = null; try { source.stop() } catch {} }
    for (const node of this.nodes) node.disconnect()
    this.sources.clear(); this.nodes.clear(); this.worklets.clear(); this.graph = null
    const ctx = this.context; this.context = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
    this.nextPop = 0; this.nextSurge = 0; this.profile = ''
  }

  dispose(): void { this.disposed = true; this.muted = true; this.release(); this.previous = null }
}
