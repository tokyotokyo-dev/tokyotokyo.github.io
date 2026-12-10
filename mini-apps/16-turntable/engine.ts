import { makeLoop, makePad, type PadName, type Sample } from './synth'

export type DeckId = 0 | 1
export type DeckSnapshot = {
  position: number
  unwrapped: number
  rate: number
  playing: boolean
  scratching: boolean
  pitch: number
  tone: number
  duration: number
  reverseFrames: number
  energy: number
  gain: number
}

// A signed sample reader is necessary: AudioBufferSourceNode.playbackRate cannot
// play backwards. All transport, interpolation and reverse reading happen here,
// on the audio render thread. No main-thread timer schedules music.
const workletSource = `
class VinylReader extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channels = []; this.sourceRate = sampleRate; this.position = 0;
    this.playing = false; this.pitch = 1; this.scratch = false;
    this.target = 0; this.scratchRate = 0; this.actualRate = 0;
    this.gain = 0; this.report = 0; this.reverseFrames = 0;
    this.port.onmessage = ({data: d}) => {
      if (d.type === 'load') {
        this.channels = d.channels; this.sourceRate = d.sampleRate;
        this.position = 0; this.target = 0; this.scratch = false;
      } else if (d.type === 'transport') {
        this.playing = d.playing; this.pitch = d.rate;
      } else if (d.type === 'scratch-start') {
        this.scratch = true; this.target = this.position; this.scratchRate = 0;
      } else if (d.type === 'scratch') {
        this.scratch = true; this.target = d.position * this.sourceRate;
        this.scratchRate = Math.max(-8, Math.min(8, d.rate));
      } else if (d.type === 'scratch-end') {
        this.scratch = false; this.scratchRate = 0;
      } else if (d.type === 'seek') {
        this.position = d.position * this.sourceRate; this.target = this.position;
      }
    };
  }
  process(inputs, outputs) {
    const output = outputs[0];
    const size = this.channels[0]?.length || 0;
    let energy = 0;
    for (let i = 0; i < output[0].length; i++) {
      let speed = this.playing ? this.pitch : 0;
      if (this.scratch) {
        const distance = this.target - this.position;
        // Consume exactly the angular distance supplied by the hand, at its
        // measured signed speed. At rest the stylus is silent, even while held.
        const step = this.scratchRate * this.sourceRate / sampleRate;
        speed = Math.abs(distance) > .001 && Math.sign(distance) === Math.sign(step)
          ? Math.sign(step) * Math.min(Math.abs(step), Math.abs(distance)) * sampleRate / this.sourceRate : 0;
      }
      this.actualRate = speed;
      if (speed < 0) this.reverseFrames++;
      const targetGain = size && Math.abs(speed) > .0001 ? 1 : 0;
      this.gain += (targetGain - this.gain) * .035;
      if (size) {
        const wrapped = ((this.position % size) + size) % size;
        const index = Math.floor(wrapped), fraction = wrapped - index;
        for (let ch = 0; ch < output.length; ch++) {
          const source = this.channels[ch] || this.channels[0];
          const value = (source[index] + (source[(index + 1) % size] - source[index]) * fraction) * this.gain;
          output[ch][i] = value; energy += value * value;
        }
        this.position += speed * this.sourceRate / sampleRate;
      }
    }
    this.report += output[0].length;
    if (this.report >= sampleRate / 60) {
      this.report = 0;
      const seconds = this.position / this.sourceRate;
      const duration = size / this.sourceRate;
      this.port.postMessage({ position: duration ? ((seconds % duration) + duration) % duration : 0,
        unwrapped: seconds, rate: this.actualRate, reverseFrames: this.reverseFrames,
        energy: Math.sqrt(energy / (output[0].length * output.length)) });
    }
    return true;
  }
}
registerProcessor('turntable-vinyl', VinylReader);
`

type Graph = { node: AudioWorkletNode; low: BiquadFilterNode; high: BiquadFilterNode; gain: GainNode }

export class TurntableEngine {
  readonly samples: [Sample, Sample] = [makeLoop(0), makeLoop(1)]
  readonly decks: [DeckSnapshot, DeckSnapshot] = [this.initial(0), this.initial(1)]
  context: AudioContext | null = null
  private graphs: Graph[] = []
  private master: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private meter = new Float32Array(256)
  private initialization: Promise<void> | null = null
  private disposed = false
  private padBuffers = new Map<PadName, AudioBuffer>()
  private padSources = new Set<AudioBufferSourceNode>()
  crossfader = .5
  padsPlayed = 0

  private initial(id: DeckId): DeckSnapshot {
    return { position: 0, unwrapped: 0, rate: 0, playing: false, scratching: false, pitch: 0, tone: 0,
      duration: this.samples[id].duration, reverseFrames: 0, energy: 0, gain: Math.SQRT1_2 }
  }

  private send(id: DeckId, message: object) { this.graphs[id]?.node.port.postMessage(message) }

  async unlock(): Promise<void> {
    if (this.disposed) throw new Error('Аудио закрыто. Обновите страницу.')
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' })
      const context = this.context
      // Resume synchronously in the user gesture, before awaiting addModule.
      const resumed = context.resume()
      this.initialization = this.initialize(context)
      await resumed
    }
    if (this.context.state === 'suspended') await this.context.resume()
    await this.initialization
    if (this.disposed) throw new Error('Аудио закрыто. Обновите страницу.')
  }

  private async initialize(context: AudioContext) {
    if (!context.audioWorklet) throw new Error('Этот браузер не поддерживает AudioWorklet. Откройте в актуальном браузере по HTTPS.')
    const url = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
    try { await context.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
    if (this.disposed) return
    const master = context.createGain()
    master.gain.value = .66
    this.master = master
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 8
    limiter.attack.value = .003; limiter.release.value = .1
    this.analyser = context.createAnalyser()
    this.analyser.fftSize = 256
    master.connect(limiter).connect(this.analyser).connect(context.destination)
    this.graphs = ([0, 1] as const).map(id => {
      const node = new AudioWorkletNode(context, 'turntable-vinyl', { numberOfInputs: 0, outputChannelCount: [2] })
      const high = context.createBiquadFilter(); high.type = 'highpass'; high.frequency.value = 20; high.Q.value = .5
      const low = context.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 20000; low.Q.value = .5
      const gain = context.createGain(); gain.gain.value = this.decks[id].gain
      node.connect(high).connect(low).connect(gain).connect(master)
      node.port.onmessage = ({ data }: MessageEvent<Pick<DeckSnapshot, 'position' | 'unwrapped' | 'rate' | 'reverseFrames' | 'energy'>>) => {
        Object.assign(this.decks[id], data)
      }
      node.port.postMessage({ type: 'load', ...this.samples[id] })
      node.port.postMessage({ type: 'seek', position: this.decks[id].position })
      node.port.postMessage({ type: 'transport', playing: this.decks[id].playing, rate: 1 + this.decks[id].pitch / 100 })
      return { node, low, high, gain }
    })
    this.setCrossfader(this.crossfader)
    this.setTone(0, this.decks[0].tone)
    this.setTone(1, this.decks[1].tone)
  }

  async toggle(id: DeckId) {
    await this.unlock()
    if (document.hidden) return
    const deck = this.decks[id]
    deck.playing = !deck.playing
    this.send(id, { type: 'transport', playing: deck.playing, rate: 1 + deck.pitch / 100 })
  }

  setPitch(id: DeckId, pitch: number) {
    const deck = this.decks[id]
    deck.pitch = Math.max(-16, Math.min(16, pitch))
    this.send(id, { type: 'transport', playing: deck.playing, rate: 1 + deck.pitch / 100 })
  }

  setTone(id: DeckId, value: number) {
    const deck = this.decks[id]; deck.tone = value
    const graph = this.graphs[id], context = this.context
    if (!graph || !context) return
    graph.low.frequency.setTargetAtTime(value < 0 ? 20000 * Math.pow(180 / 20000, -value / 100) : 20000, context.currentTime, .012)
    graph.high.frequency.setTargetAtTime(value > 0 ? 20 * Math.pow(5000 / 20, value / 100) : 20, context.currentTime, .012)
  }

  setCrossfader(value: number) {
    this.crossfader = Math.max(0, Math.min(1, value))
    this.decks[0].gain = Math.cos(this.crossfader * Math.PI / 2)
    this.decks[1].gain = Math.sin(this.crossfader * Math.PI / 2)
    this.graphs.forEach((graph, id) => graph.gain.gain.setTargetAtTime(this.decks[id].gain, this.context!.currentTime, .008))
  }

  async beginScratch(id: DeckId) {
    await this.unlock()
    if (document.hidden) return
    this.decks[id].scratching = true
    this.send(id, { type: 'scratch-start' })
  }

  scratch(id: DeckId, position: number, rate: number) {
    if (!this.decks[id].scratching) return
    this.send(id, { type: 'scratch', position, rate })
  }

  endScratch(id: DeckId) {
    this.decks[id].scratching = false
    this.send(id, { type: 'scratch-end' })
  }

  cue(id: DeckId) {
    this.endScratch(id)
    this.send(id, { type: 'seek', position: 0 })
    this.decks[id].position = 0; this.decks[id].unwrapped = 0
  }

  seek(id: DeckId, position: number) {
    const deck = this.decks[id]
    deck.position = Math.max(0, Math.min(deck.duration, position))
    deck.unwrapped = deck.position
    this.send(id, { type: 'seek', position: deck.position })
  }

  async upload(id: DeckId, file: File) {
    if (file.size > 40 * 1024 * 1024) throw new Error('Файл больше 40 МБ. Выберите файл поменьше.')
    await this.unlock()
    let decoded: AudioBuffer
    try { decoded = await this.context!.decodeAudioData(await file.arrayBuffer()) }
    catch { throw new Error('Не удалось прочитать аудио. Попробуйте WAV, MP3 или M4A.') }
    if (decoded.duration < .1) throw new Error('Аудио слишком короткое.')
    if (decoded.duration > 600) throw new Error('Длина аудио: до 10 минут.')
    if (this.disposed) return
    const channels = Array.from({ length: Math.min(decoded.numberOfChannels, 2) }, (_, ch) => decoded.getChannelData(ch).slice())
    const sample = { channels, duration: decoded.duration, sampleRate: decoded.sampleRate }
    this.samples[id] = sample
    this.decks[id].duration = sample.duration
    this.decks[id].position = 0; this.decks[id].unwrapped = 0
    this.decks[id].scratching = false
    this.send(id, { type: 'load', ...sample })
  }

  async resetLoop(id: DeckId) {
    await this.unlock()
    const sample = makeLoop(id)
    this.samples[id] = sample
    this.decks[id].duration = sample.duration
    this.decks[id].position = 0; this.decks[id].unwrapped = 0
    this.decks[id].scratching = false
    this.send(id, { type: 'load', ...sample })
  }

  async pad(name: PadName) {
    await this.unlock()
    if (document.hidden || !this.context || !this.master) return
    let buffer = this.padBuffers.get(name)
    if (!buffer) {
      const samples = makePad(name, this.context.sampleRate)
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate)
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
      this.padBuffers.set(name, buffer)
    }
    const source = this.context.createBufferSource()
    source.buffer = buffer; source.connect(this.master)
    source.onended = () => { source.disconnect(); this.padSources.delete(source) }
    this.padSources.add(source)
    source.start(); this.padsPlayed++
  }

  outputLevel() {
    if (!this.analyser || this.context?.state !== 'running') return 0
    this.analyser.getFloatTimeDomainData(this.meter as Float32Array<ArrayBuffer>)
    return Math.sqrt(this.meter.reduce((sum, value) => sum + value * value, 0) / this.meter.length)
  }

  async suspend() {
    this.decks.forEach((deck, id) => {
      deck.playing = false; deck.scratching = false; deck.rate = 0
      this.send(id as DeckId, { type: 'scratch-end' })
      this.send(id as DeckId, { type: 'transport', playing: false, rate: 1 + deck.pitch / 100 })
    })
    this.padSources.forEach(source => { try { source.stop() } catch { /* Already ended. */ } })
    if (this.context?.state === 'running') await this.context.suspend()
  }

  dispose() {
    this.disposed = true
    this.padSources.forEach(source => { try { source.stop() } catch { /* Already ended. */ } })
    this.graphs.forEach(graph => { graph.node.port.onmessage = null; graph.node.port.close(); graph.node.disconnect(); graph.high.disconnect(); graph.low.disconnect(); graph.gain.disconnect() })
    this.graphs = []; this.master?.disconnect(); this.analyser?.disconnect()
    if (this.context && this.context.state !== 'closed') void this.context.close()
  }
}
