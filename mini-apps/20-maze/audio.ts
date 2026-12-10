/** All sound is synthesised locally and unlocked by a deliberate button press. */
export class MazeAudio {
  private context: AudioContext | null = null
  private hum: GainNode | null = null
  private master: GainNode | null = null
  private voices: OscillatorNode[] = []
  async unlock(): Promise<boolean> {
    try {
      if (!this.context) {
        this.context = new AudioContext()
        const ctx = this.context
        this.master = ctx.createGain(); this.master.gain.value = .45; this.master.connect(ctx.destination)
        this.hum = ctx.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master)
        for (const frequency of [98, 147]) {
          const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = frequency
          osc.connect(this.hum); osc.start(); this.voices.push(osc)
        }
      }
      await this.context.resume()
      return this.context.state === 'running'
    } catch { return false }
  }
  guidance(distance: number, enabled: boolean) {
    const ctx = this.context
    if (!ctx || !this.hum) return
    const volume = enabled ? .11 * Math.pow(Math.max(0, 1 - distance / 36), 2) : 0
    this.hum.gain.setTargetAtTime(volume, ctx.currentTime, .16)
  }
  step() {
    const ctx = this.context
    if (!ctx || !this.master || ctx.state !== 'running') return
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .09), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / data.length * 7)
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    filter.type = 'lowpass'; filter.frequency.value = 480; gain.gain.value = .22
    source.buffer = buffer; source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start()
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
  }
  suspend() { if (this.context?.state === 'running') void this.context.suspend().catch(() => {}) }
  close() {
    this.voices.forEach(osc => { try { osc.stop(); osc.disconnect() } catch { /* Already stopped. */ } })
    this.voices = []; if (this.context) void this.context.close().catch(() => {})
    this.context = null; this.hum = null; this.master = null
  }
  get state(): string { return this.context?.state ?? 'off' }
}
