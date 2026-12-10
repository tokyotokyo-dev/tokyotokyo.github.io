const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

class CombustionProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 30000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'combustion', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'starter', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'roughness', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'openness', defaultValue: 0.3, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ]
  }

  constructor() {
    super()
    this.ring = new Float32Array(16384)
    this.cursor = 0
    this.untilFire = 0
    this.cylinder = 0
    this.randomState = 0x2f6e2b1
    this.rpm = 0
    this.load = 0
    this.activity = 0
    this.startLevel = 0
    this.motorPhase = 0
    this.air = 0
    this.airDecay = Math.pow(.93, 48000 / sampleRate)
    this.airScale = Math.sqrt((.07 / 1.93) / ((1 - this.airDecay) / (1 + this.airDecay)))
    this.dcInput = 0
    this.dcOutput = 0
    this.alive = true
    this.configure({ cylinders: 4, banks: 1, rotors: 0, litres: 1.6, idle: 950 })
    this.port.onmessage = ({ data }) => {
      if (data.type === 'configure') this.configure(data)
      if (data.type === 'dispose') this.alive = false
    }
  }

  random() {
    let value = this.randomState | 0
    value ^= value << 13; value ^= value >>> 17; value ^= value << 5
    this.randomState = value
    return (value >>> 0) / 2147483648 - 1
  }

  configure(profile) {
    const rotors = clamp(Number(profile.rotors) || 0, 0, 4)
    const cylinders = clamp(Number(profile.cylinders) || 1, 1, 16)
    this.idle = clamp(Number(profile.idle) || 950, 500, 2000)
    const signature = [rotors, cylinders, profile.banks || 1, Number(profile.litres) || 2, Boolean(profile.diesel), Boolean(profile.twoStroke)].join(':')
    if (signature === this.signature) return
    this.signature = signature
    this.count = rotors || cylinders
    this.cycleDivisor = rotors > 0 || profile.twoStroke ? 60 : 120
    this.diesel = Boolean(profile.diesel)
    this.rotary = rotors > 0
    this.gaps = cylinders === 2 && profile.banks > 1 && !rotors ? [.4375, .5625] : Array(this.count).fill(1 / this.count)
    const volume = clamp((Number(profile.litres) || 2) / this.count, .12, 3)
    const body = clamp(108 / Math.pow(volume / .4, .23), 58, 155)
    const tail = this.diesel ? .019 : rotors ? .009 : .014 + Math.sqrt(volume) * .004
    const length = Math.min(12288, Math.ceil(sampleRate * .055))
    const noiseDecay = Math.pow(.55, 48000 / sampleRate)
    const noiseScale = Math.sqrt((.45 / 1.55) / ((1 - noiseDecay) / (1 + noiseDecay)))
    this.kernels = Array.from({ length: 4 }, (_, variant) => {
      const low = new Float32Array(length), edge = new Float32Array(length)
      const resonance = body * (variant % 2 ? 1.035 : .98)
      let lowMean = 0, edgeMean = 0, air = 0
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate
        const attack = 1 - Math.exp(-t / .00028)
        const fade = Math.max(0, 1 - Math.pow(i / length, 4))
        air = air * noiseDecay + this.random() * (1 - noiseDecay) * noiseScale
        low[i] = attack * fade * (
          .64 * Math.sin(t * Math.PI * 2 * resonance) * Math.exp(-t / tail)
          + .22 * Math.sin(t * Math.PI * 2 * resonance * 2.14) * Math.exp(-t / .007)
          + .52 * (Math.exp(-t / .0018) - Math.exp(-t / .00022))
        )
        edge[i] = attack * fade * (
          .28 * Math.sin(t * Math.PI * 2 * (rotors ? 780 : this.diesel ? 610 : 470)) * Math.exp(-t / .004)
          + (this.diesel ? .38 : .22) * air * Math.exp(-t / .0028)
          + .35 * (Math.exp(-t / .00065) - Math.exp(-t / .00012))
        )
        lowMean += low[i]; edgeMean += edge[i]
      }
      // A zero-area pulse prevents low-frequency DC buildup as firing events overlap.
      for (let i = 0; i < length; i++) {
        const window = 1 - Math.cos(2 * Math.PI * i / (length - 1))
        low[i] -= lowMean / (length - 1) * window
        edge[i] -= edgeMean / (length - 1) * window
      }
      return { low, edge }
    })
    this.cylinder = 0
    this.untilFire = 0
    this.ring.fill(0)
  }

  fire(firingHz, roughness, openness) {
    const idleFraction = clamp(1 - (this.rpm - this.idle) / 1800, 0, 1)
    const variation = this.random() * (.018 + roughness * idleFraction * .09)
    const bank = this.cylinder % 4
    const kernel = this.kernels[bank]
    const level = this.activity * (.3 + this.load * .7) * .48
      * Math.pow(32 / Math.max(18, firingHz), .3) * (1 + variation)
    const edgeLevel = .3 + this.load * .5 + openness * .7
    const delay = bank % 2 ? Math.round(sampleRate * .0012) : 0
    for (let i = 0; i < kernel.low.length; i++) {
      const index = (this.cursor + i + delay) & 16383
      this.ring[index] += level * (kernel.low[i] + kernel.edge[i] * edgeLevel)
    }
    const gap = this.gaps[this.cylinder % this.gaps.length]
    this.cylinder = (this.cylinder + 1) % this.count
    this.untilFire += gap * (1 + variation * idleFraction * .12)
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false
    const output = outputs[0][0]
    const targetRpm = parameters.rpm[0], targetLoad = parameters.throttle[0]
    const targetActivity = parameters.combustion[0], targetStarter = parameters.starter[0]
    const roughness = parameters.roughness[0], openness = parameters.openness[0]
    const smooth = 1 - Math.exp(-1 / (sampleRate * .018))
    const dc = Math.exp(-2 * Math.PI * 28 / sampleRate)
    for (let i = 0; i < output.length; i++) {
      this.rpm += (targetRpm - this.rpm) * smooth
      this.load += (targetLoad - this.load) * smooth
      this.activity += (targetActivity - this.activity) * smooth
      this.startLevel += (targetStarter - this.startLevel) * smooth
      const cycleHz = this.rpm / this.cycleDivisor
      this.untilFire -= cycleHz / sampleRate
      if (this.untilFire <= 0 && this.rpm > 50 && this.activity > .0001) {
        this.fire(cycleHz * this.count, roughness, openness)
      } else if (this.activity <= .0001 || this.rpm <= 50) this.untilFire = 0
      this.air = this.air * this.airDecay + this.random() * (1 - this.airDecay) * this.airScale
      this.motorPhase = (this.motorPhase + (38 + this.rpm * .09) / sampleRate) % 1
      const starter = this.startLevel * (.05 * Math.sin(this.motorPhase * Math.PI * 2) + .11 * this.air)
      const value = this.ring[this.cursor] + starter + this.air * this.activity * (.004 + this.load * .009)
      this.ring[this.cursor] = 0
      this.cursor = (this.cursor + 1) & 16383
      this.dcOutput = value - this.dcInput + dc * this.dcOutput
      this.dcInput = value
      output[i] = this.dcOutput
    }
    return true
  }
}

registerProcessor('engine-combustion', CombustionProcessor)
