import { HARMONIES, TRACKS, loopSeconds, rng, stepOffset, trackVolume, type Pattern, type Track } from './pattern'

type Context = AudioContext | OfflineAudioContext
interface Graph {
  ctx: Context
  master: GainNode
  tracks: Record<Track, GainNode>
  rain: GainNode
  vinyl: GainNode
  analyser: AnalyserNode
  cache: Map<string, AudioBuffer>
}

// Both live playback and offline export call these exact graph/scheduling functions.
function createGraph(ctx: Context, pattern: Pattern): Graph {
  const master = ctx.createGain(), analyser = ctx.createAnalyser()
  master.gain.value = .62
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -12; compressor.knee.value = 12; compressor.ratio.value = 4
  compressor.attack.value = .003; compressor.release.value = .18
  master.connect(compressor); compressor.connect(analyser); analyser.connect(ctx.destination)
  analyser.fftSize = 1024
  const tracks = {} as Graph['tracks']
  for (const { id } of TRACKS) { tracks[id] = ctx.createGain(); tracks[id].gain.value = trackVolume(pattern, id); tracks[id].connect(master) }
  const rain = ctx.createGain(), vinyl = ctx.createGain()
  rain.gain.value = pattern.rain; vinyl.gain.value = pattern.vinyl
  rain.connect(master); vinyl.connect(master)
  return { ctx, master, tracks, rain, vinyl, analyser, cache: new Map() }
}

function envelope(ctx: Context, target: AudioNode, time: number, peak: number, duration: number, attack = .003) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(peak, time + attack)
  gain.gain.exponentialRampToValueAtTime(.0001, time + duration)
  gain.connect(target)
  return gain
}
function tone(graph: Graph, target: AudioNode, time: number, frequency: number, duration: number, volume: number, shape: OscillatorType = 'sine', endFrequency?: number, detune = 0) {
  const oscillator = graph.ctx.createOscillator(), gain = envelope(graph.ctx, target, time, volume, duration, shape === 'triangle' ? .009 : .003)
  oscillator.type = shape; oscillator.frequency.setValueAtTime(frequency, time); oscillator.detune.value = detune
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration * .7)
  oscillator.connect(gain); oscillator.start(time); oscillator.stop(time + duration + .015)
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
}
function noiseBuffer(graph: Graph, kind: 'drum' | 'rain' | 'vinyl', seed: number, seconds: number) {
  const key = `${kind}:${seed}:${seconds}`
  const existing = graph.cache.get(key)
  if (existing) return existing
  const length = Math.ceil(graph.ctx.sampleRate * seconds), buffer = graph.ctx.createBuffer(1, length, graph.ctx.sampleRate)
  const data = buffer.getChannelData(0), random = rng(seed || 1)
  let smooth = 0, crackle = 0
  for (let i = 0; i < length; i++) {
    const white = random() * 2 - 1
    if (kind === 'rain') { smooth = smooth * .86 + white * .14; data[i] = smooth * .3 }
    else if (kind === 'vinyl') { crackle *= .82; if (random() < .00045) crackle = white * .55; data[i] = white * .012 + crackle }
    else data[i] = white
  }
  // A bounded cache also keeps sessions with repeated pattern generation small.
  if (graph.cache.size >= 48) graph.cache.delete(graph.cache.keys().next().value as string)
  graph.cache.set(key, buffer)
  return buffer
}
function noiseHit(graph: Graph, target: AudioNode, time: number, seed: number, highpass: number, duration: number, volume: number) {
  const source = graph.ctx.createBufferSource(), filter = graph.ctx.createBiquadFilter()
  source.buffer = noiseBuffer(graph, 'drum', seed, .24)
  filter.type = 'highpass'; filter.frequency.value = highpass
  const gain = envelope(graph.ctx, target, time, volume, duration)
  source.connect(filter); filter.connect(gain); source.start(time); source.stop(time + duration + .01)
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
}
function scheduleAmbience(graph: Graph, pattern: Pattern, time: number) {
  const seconds = loopSeconds(pattern)
  for (const kind of ['rain', 'vinyl'] as const) {
    const source = graph.ctx.createBufferSource()
    source.buffer = noiseBuffer(graph, kind, pattern.seed ^ (kind === 'rain' ? 0x71aa : 0x4cb1), seconds)
    source.connect(graph[kind]); source.start(time); source.stop(time + seconds)
    source.onended = () => source.disconnect()
  }
}
const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
function scheduleStep(graph: Graph, pattern: Pattern, step: number, time: number) {
  const chordIndex = Math.floor(step / 4), harmony = HARMONIES[pattern.harmony]
  const hitSeed = pattern.seed ^ ((step + 1) * 7577)
  if (pattern.steps.kick[step]) tone(graph, graph.tracks.kick, time, 148, .34, .88, 'sine', 44)
  if (pattern.steps.snare[step]) {
    noiseHit(graph, graph.tracks.snare, time, hitSeed, 1050, .18, .48)
    tone(graph, graph.tracks.snare, time, 180, .09, .28, 'triangle', 110)
  }
  if (pattern.steps.hat[step]) noiseHit(graph, graph.tracks.hat, time, hitSeed ^ 0x125, 7100, step % 4 === 2 ? .1 : .052, .3)
  if (pattern.steps.perc[step]) tone(graph, graph.tracks.perc, time, step % 2 ? 620 : 430, .105, .32, 'triangle', 260)
  if (pattern.steps.bass[step]) {
    const filter = graph.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 750; filter.connect(graph.tracks.bass)
    tone(graph, filter, time, frequency(harmony.roots[chordIndex] + (step % 4 === 3 ? 12 : 0)), .4, .65, 'triangle')
    // Filter is released after its voice, including in OfflineAudioContext.
    const cleanup = graph.ctx.createConstantSource(); cleanup.offset.value = 0; cleanup.connect(filter)
    cleanup.start(time); cleanup.stop(time + .45); cleanup.onended = () => { cleanup.disconnect(); filter.disconnect() }
  }
  if (pattern.steps.keys[step]) {
    const filter = graph.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1700; filter.Q.value = .5; filter.connect(graph.tracks.keys)
    const notes = harmony.chords[chordIndex]
    notes.forEach((midi, index) => tone(graph, filter, time, frequency(midi), 1.25, .18, 'triangle', undefined, index % 2 ? 3 : -3))
    const cleanup = graph.ctx.createConstantSource(); cleanup.offset.value = 0; cleanup.connect(filter)
    cleanup.start(time); cleanup.stop(time + 1.3); cleanup.onended = () => { cleanup.disconnect(); filter.disconnect() }
  }
}

export interface Visual { step: number; progress: number; kick: boolean; wave: Uint8Array<ArrayBuffer> }
export class Sequencer {
  private context: AudioContext | null = null
  private graph: Graph | null = null
  private timer: number | undefined
  private token = 0
  private latest: Pattern
  private cycle: Pattern
  private cycleStart = 0
  private nextStep = 0
  private queue: { time: number; step: number; start: number; length: number; kick: boolean }[] = []
  private visualStep = -1
  private visualStart = 0
  private visualLength = 1
  private visualKick = false
  private wave = new Uint8Array(1024)
  readonly onStopped: () => void
  constructor(pattern: Pattern, onStopped: () => void) { this.latest = pattern; this.cycle = pattern; this.onStopped = onStopped }
  update(pattern: Pattern) {
    this.latest = pattern
    if (this.graph && this.context?.state === 'running') {
      for (const { id } of TRACKS) this.graph.tracks[id].gain.setTargetAtTime(trackVolume(pattern, id), this.context.currentTime, .012)
      this.graph.rain.gain.setTargetAtTime(pattern.rain, this.context.currentTime, .012)
      this.graph.vinyl.gain.setTargetAtTime(pattern.vinyl, this.context.currentTime, .012)
    }
  }
  get audioState() { return this.context?.state ?? 'closed' }
  get pending() { return this.queue.length }
  async start() {
    this.stop(false)
    const token = ++this.token
    const ctx = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' })
    this.context = ctx
    ctx.onstatechange = () => { if (this.context === ctx && ctx.state === 'suspended') this.stop() }
    await ctx.resume()
    if (token !== this.token || document.hidden || ctx.state !== 'running') { if (ctx.state !== 'closed') void ctx.close(); return false }
    this.graph = createGraph(ctx, this.latest)
    this.cycle = this.latest; this.cycleStart = ctx.currentTime + .065; this.nextStep = 0
    this.schedule()
    this.timer = window.setInterval(() => this.schedule(), 25)
    return true
  }
  private schedule() {
    const ctx = this.context, graph = this.graph
    if (!ctx || !graph || ctx.state !== 'running') return
    // A delayed foreground timer restarts from now; never dump missed notes at once.
    if (this.cycleStart + stepOffset(this.cycle, this.nextStep) < ctx.currentTime - .08) {
      this.cycleStart = ctx.currentTime + .045; this.nextStep = 0; this.cycle = this.latest; this.queue = []
    }
    while (this.cycleStart + stepOffset(this.cycle, this.nextStep) < ctx.currentTime + .12) {
      const step = this.nextStep
      if (step === 0) { this.cycle = this.latest; scheduleAmbience(graph, this.cycle, this.cycleStart) }
      const time = this.cycleStart + stepOffset(this.cycle, step)
      scheduleStep(graph, this.cycle, step, time)
      this.queue.push({ time, step, start: this.cycleStart, length: loopSeconds(this.cycle), kick: this.cycle.steps.kick[step] })
      this.nextStep++
      if (this.nextStep === 16) { this.nextStep = 0; this.cycleStart += loopSeconds(this.cycle) }
    }
  }
  visual(): Visual {
    if (!this.context || !this.graph) return { step: -1, progress: 0, kick: false, wave: this.wave.fill(128) }
    const now = this.context.currentTime
    while (this.queue.length && this.queue[0].time <= now) {
      const current = this.queue.shift()!
      this.visualStep = current.step; this.visualStart = current.start; this.visualLength = current.length; this.visualKick = current.kick
    }
    this.graph.analyser.getByteTimeDomainData(this.wave)
    return { step: this.visualStep, progress: this.visualStep < 0 ? 0 : Math.min(1, Math.max(0, (now - this.visualStart) / this.visualLength)), kick: this.visualKick, wave: this.wave }
  }
  stop(notify = true) {
    ++this.token
    if (this.timer !== undefined) window.clearInterval(this.timer)
    this.timer = undefined; this.queue = []; this.visualStep = -1
    const ctx = this.context
    this.context = null
    if (ctx) { ctx.onstatechange = null; this.graph?.master.disconnect(); if (ctx.state !== 'closed') void ctx.close().catch(() => {}) }
    this.graph = null
    if (notify) this.onStopped()
  }
}

export async function renderWav(pattern: Pattern): Promise<Blob> {
  const duration = loopSeconds(pattern) * 2 + 1.35, sampleRate = 44100
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate)
  const graph = createGraph(ctx, pattern)
  for (let cycle = 0; cycle < 2; cycle++) {
    const start = cycle * loopSeconds(pattern)
    scheduleAmbience(graph, pattern, start)
    for (let step = 0; step < 16; step++) scheduleStep(graph, pattern, step, start + stepOffset(pattern, step))
  }
  const rendered = await ctx.startRendering()
  const length = rendered.length, channels = rendered.numberOfChannels
  const data = new ArrayBuffer(44 + length * channels * 2), view = new DataView(data)
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)) }
  text(0, 'RIFF'); view.setUint32(4, data.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * channels * 2, true)
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, length * channels * 2, true)
  const channelData = Array.from({ length: channels }, (_, channel) => rendered.getChannelData(channel))
  let offset = 44
  for (let i = 0; i < length; i++) for (let channel = 0; channel < channels; channel++) {
    const sample = Math.max(-1, Math.min(1, channelData[channel][i]))
    view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true); offset += 2
  }
  return new Blob([data], { type: 'audio/wav' })
}
