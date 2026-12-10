export const TRACKS = [
  { id: 'kick', name: 'Kick', detail: 'Бочка' },
  { id: 'snare', name: 'Snare', detail: 'Малый' },
  { id: 'hat', name: 'Hi-hat', detail: 'Хэты' },
  { id: 'perc', name: 'Perc', detail: 'Перкуссия' },
  { id: 'bass', name: 'Bass', detail: 'Бас' },
  { id: 'keys', name: 'Keys', detail: 'Аккорды' },
] as const

export type Track = typeof TRACKS[number]['id']
export const HARMONIES = {
  evening: { name: 'Am7 · Fmaj7 · Dm7 · Em7', chords: [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [52, 55, 59, 62]], roots: [33, 29, 26, 28] },
  window: { name: 'Dm9 · G7 · Cmaj7 · Am7', chords: [[50, 53, 57, 60, 64], [55, 59, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]], roots: [26, 31, 24, 33] },
  night: { name: 'Em7 · Cmaj7 · Am7 · Bm7', chords: [[52, 55, 59, 62], [48, 52, 55, 59], [57, 60, 64, 67], [59, 62, 66, 69]], roots: [28, 24, 33, 35] },
} as const

export interface Pattern {
  version: 1
  tempo: number
  swing: number
  harmony: keyof typeof HARMONIES
  seed: number
  steps: Record<Track, boolean[]>
  volumes: Record<Track, number>
  muted: Record<Track, boolean>
  solo: Record<Track, boolean>
  rain: number
  vinyl: number
  haptics: boolean
}

const mask = (...steps: number[]) => Array.from({ length: 16 }, (_, i) => steps.includes(i))
export function initialPattern(): Pattern {
  return {
    version: 1, tempo: 78, swing: 24, harmony: 'evening', seed: 47821,
    steps: { kick: mask(0, 6, 8, 14), snare: mask(4, 12), hat: mask(0, 2, 4, 6, 8, 10, 12, 14), perc: mask(7, 15), bass: mask(0, 3, 6, 8, 11, 14), keys: mask(0, 4, 8, 12) },
    volumes: { kick: .8, snare: .52, hat: .36, perc: .35, bass: .58, keys: .45 },
    muted: { kick: false, snare: false, hat: false, perc: false, bass: false, keys: false },
    solo: { kick: false, snare: false, hat: false, perc: false, bass: false, keys: false },
    rain: .12, vinyl: .18, haptics: false,
  }
}

function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value) }
function numberIn(value: unknown, min: number, max: number): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max }
export function validatePattern(value: unknown): Pattern | null {
  if (!record(value) || value.version !== 1 || !numberIn(value.tempo, 55, 120) || !Number.isInteger(value.tempo) || !numberIn(value.swing, 0, 60) || !Number.isInteger(value.swing)) return null
  if (!numberIn(value.seed, 1, 0x7fffffff) || !Number.isInteger(value.seed) || typeof value.harmony !== 'string' || !Object.hasOwn(HARMONIES, value.harmony)) return null
  if (!numberIn(value.rain, 0, 1) || !numberIn(value.vinyl, 0, 1) || typeof value.haptics !== 'boolean' || !record(value.steps) || !record(value.volumes)) return null
  if (value.muted !== undefined && !record(value.muted) || value.solo !== undefined && !record(value.solo)) return null
  const steps = {} as Pattern['steps'], volumes = {} as Pattern['volumes'], muted = {} as Pattern['muted'], solo = {} as Pattern['solo']
  for (const { id } of TRACKS) {
    const row = value.steps[id], volume = value.volumes[id]
    if (!Array.isArray(row) || row.length !== 16 || !row.every(v => typeof v === 'boolean') || !numberIn(volume, 0, 1)) return null
    steps[id] = [...row] as boolean[]; volumes[id] = volume
    const muteValue = record(value.muted) ? value.muted[id] : false
    const soloValue = record(value.solo) ? value.solo[id] : false
    if (typeof muteValue !== 'boolean' || typeof soloValue !== 'boolean') return null
    muted[id] = muteValue; solo[id] = soloValue
  }
  return { version: 1, tempo: value.tempo, swing: value.swing, seed: value.seed, harmony: value.harmony as Pattern['harmony'], rain: value.rain, vinyl: value.vinyl, haptics: value.haptics, steps, volumes, muted, solo }
}

export function trackVolume(pattern: Pattern, track: Track) {
  const hasSolo = TRACKS.some(({ id }) => pattern.solo[id])
  return pattern.muted[track] || hasSolo && !pattern.solo[track] ? 0 : pattern.volumes[track]
}

export function rng(seed: number) {
  let state = seed | 0
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296 }
}
export function generatePattern(previous: Pattern): Pattern {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)
  const seed = (bytes[0] & 0x7fffffff) || 1, random = rng(seed)
  const generated = initialPattern()
  generated.seed = seed
  generated.steps.kick = mask(0, 8, random() > .5 ? 6 : 7, random() > .5 ? 14 : 10)
  generated.steps.snare = mask(4, 12, ...(random() > .55 ? [15] : []))
  generated.steps.hat = Array.from({ length: 16 }, (_, i) => random() < (i % 2 === 0 ? .88 : .18))
  generated.steps.perc = mask(random() > .5 ? 3 : 7, random() > .5 ? 11 : 15)
  generated.steps.bass = Array.from({ length: 16 }, (_, i) => i % 4 === 0 || random() < .18)
  generated.steps.keys = mask(0, 4, 8, 12)
  const choices = Object.keys(HARMONIES) as Pattern['harmony'][]
  return { ...previous, seed, steps: generated.steps, harmony: choices[Math.floor(random() * choices.length)] }
}

export function encodePattern(pattern: Pattern) { return btoa(JSON.stringify(pattern)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') }
export function decodePattern(hash: string): Pattern | null {
  if (!hash.startsWith('#lofi=') || hash.length > 7000) return null
  try { return validatePattern(JSON.parse(atob(hash.slice(6).replaceAll('-', '+').replaceAll('_', '/')))) } catch { return null }
}
export const LOOP_STEPS = 16
export const loopSeconds = (pattern: Pattern) => 240 / pattern.tempo
export const stepOffset = (pattern: Pattern, step: number) => (60 / pattern.tempo / 4) * (step + (step % 2 ? pattern.swing / 100 : 0))
