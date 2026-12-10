export type Sample = { channels: Float32Array[]; sampleRate: number; duration: number }
export type PadName = 'kick' | 'snare' | 'hat' | 'stab'

const TAU = Math.PI * 2
export const BPM = 96
export const REVOLUTION_SECONDS = 1.8

function noise(seed: number) {
  let value = seed >>> 0
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 2147483648 - 1 }
}

export function makePad(name: PadName, sampleRate = 32000): Float32Array {
  const length = Math.floor(sampleRate * (name === 'hat' ? .12 : name === 'stab' ? .6 : .42))
  const data = new Float32Array(length)
  const random = noise(49231 + name.length)
  let previousNoise = 0
  let phase = 0
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    const n = random()
    const attack = Math.min(1, t * 650)
    if (name === 'kick') {
      phase += TAU * (47 + 115 * Math.exp(-t * 35)) / sampleRate
      data[i] = .9 * Math.sin(phase) * Math.exp(-t * 11) + n * Math.exp(-t * 190) * .12
    } else if (name === 'snare') {
      data[i] = attack * (.55 * n * Math.exp(-t * 18) + .3 * Math.sin(TAU * 185 * t) * Math.exp(-t * 28))
    } else if (name === 'hat') {
      data[i] = attack * (n - previousNoise) * Math.exp(-t * 45) * .26
    } else {
      const chord = [261.6256, 311.127, 391.995]
      const signal = chord.reduce((sum, hz) => sum + Math.sin(TAU * hz * t) + .28 * Math.sin(TAU * hz * 2.004 * t), 0)
      data[i] = signal * .18 * attack * Math.exp(-t * 7)
    }
    previousNoise = n
  }
  return data
}

// Two compatible, locally synthesized 4-bar loops. No assets or network requests.
export function makeLoop(deck: 0 | 1): Sample {
  const sampleRate = 32000
  const beat = 60 / BPM
  const length = Math.round(sampleRate * beat * 16)
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  const samples = { kick: makePad('kick'), snare: makePad('snare'), hat: makePad('hat'), stab: makePad('stab') }
  function add(voice: Float32Array, at: number, gain: number, pan = 0) {
    const start = Math.floor(at * sampleRate)
    for (let i = 0; i < voice.length; i++) {
      const index = (start + i) % length
      left[index] += voice[i] * gain * (1 - Math.max(0, pan) * .5)
      right[index] += voice[i] * gain * (1 + Math.min(0, pan) * .5)
    }
  }
  for (let step = 0; step < 32; step++) {
    const at = step * beat / 2
    add(samples.hat, at, deck === 0 ? (step % 2 ? .24 : .4) : .2, step % 2 ? .3 : -.3)
    if (deck === 0) {
      if ([0, 6, 8, 14, 16, 22, 24, 27, 30].includes(step)) add(samples.kick, at, .78)
      if (step % 8 === 4) add(samples.snare, at, .66)
      if (step === 15 || step === 29) add(samples.snare, at, .16)
    } else {
      if ([0, 10, 16, 26].includes(step)) add(samples.kick, at, .43)
      if (step % 8 === 4) add(samples.snare, at, .3)
      if ([0, 3, 7, 12, 16, 19, 23, 28].includes(step)) add(samples.stab, at, .62, step % 2 ? .25 : -.25)
    }
  }
  if (deck === 0) {
    const notes = [65.406, 65.406, 77.782, 58.27, 65.406, 65.406, 77.782, 97.999]
    notes.forEach((hz, index) => {
      const voice = new Float32Array(Math.floor(sampleRate * beat * 1.5))
      for (let i = 0; i < voice.length; i++) {
        const t = i / sampleRate
        voice[i] = (Math.sin(TAU * hz * t) + .2 * Math.sin(TAU * hz * 2 * t)) * .25 * Math.min(1, t * 200) * Math.exp(-t * 5)
      }
      add(voice, index * beat * 2, .75)
    })
  }
  for (let i = 0; i < length; i++) {
    left[i] = Math.tanh(left[i] * 1.25) * .82
    right[i] = Math.tanh(right[i] * 1.25) * .82
  }
  return { channels: [left, right], sampleRate, duration: length / sampleRate }
}

export function waveform(sample: Sample, count = 180): number[] {
  const data = sample.channels[0]
  const stride = data.length / count
  return Array.from({ length: count }, (_, bucket) => {
    let peak = 0
    for (let i = Math.floor(bucket * stride); i < Math.floor((bucket + 1) * stride); i++) peak = Math.max(peak, Math.abs(data[i]))
    return peak
  })
}
