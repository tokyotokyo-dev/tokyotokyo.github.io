export const SAVE_KEY = 'core-v1'
export const CORE_NAMES = ['Периметр', 'Реактор', 'Цитадель'] as const
export const LAYER_NAMES = ['Внешняя броня', 'Магнитный щит', 'Внутренняя броня', 'Сердцевина'] as const
export const HEALTH = [
  [600, 900, 1_400, 2_100],
  [4_000, 6_000, 9_000, 13_000],
  [22_000, 32_000, 46_000, 64_000],
] as const
export type Upgrade = 'laser' | 'drones' | 'crit'
export type Game = {
  version: 1; core: number; layer: number; hp: number; bits: number;
  laser: number; drones: number; crit: number; elapsed: number;
  damage: number; taps: number; crits: number; earned: number;
  started: boolean; won: boolean;
}
export const LIMITS: Record<Upgrade, number> = { laser: 12, drones: 5, crit: 7 }
export const freshGame = (): Game => ({
  version: 1, core: 0, layer: 0, hp: HEALTH[0][0], bits: 0,
  laser: 0, drones: 0, crit: 0, elapsed: 0, damage: 0, taps: 0,
  crits: 0, earned: 0, started: false, won: false,
})
export const laserDamage = (g: Game) => Math.round(10 * 1.5 ** g.laser)
export const critChance = (g: Game) => 5 + g.crit * 5
export const droneDamage = (g: Game) => Math.round(laserDamage(g) * .36)
export const droneDps = (g: Game) => Math.round(droneDamage(g) * g.drones / .85)
export const price = (g: Game, kind: Upgrade) => Math.ceil(
  (kind === 'laser' ? 45 : kind === 'drones' ? 120 : 90) *
  (kind === 'laser' ? 2 : kind === 'drones' ? 2.3 : 2.2) ** g[kind],
)
export function buy(g: Game, kind: Upgrade): Game {
  const cost = price(g, kind)
  if (g.won || g[kind] >= LIMITS[kind] || g.bits < cost) return g
  return { ...g, [kind]: g[kind] + 1, bits: g.bits - cost }
}
export type Impact = { damage: number; critical: boolean; broken: boolean; bonus: number; won: boolean }
export function attack(g: Game, source: 'tap' | 'drone', roll = Math.random()): { game: Game; impact: Impact } {
  const critical = source === 'tap' && roll < critChance(g) / 100
  if (g.won) return { game: g, impact: { damage: 0, critical: false, broken: false, bonus: 0, won: true } }
  const damage = Math.min(g.hp, (source === 'tap' ? laserDamage(g) : droneDamage(g)) * (critical ? 3 : 1))
  const broken = damage >= g.hp
  const bonus = broken ? [90, 160, 250, 400][g.layer] * (g.core + 1) : 0
  const reward = Math.max(1, Math.round(damage * .45)) + bonus
  const next = { ...g, started: true, hp: g.hp - damage, damage: g.damage + damage,
    bits: g.bits + reward, earned: g.earned + reward,
    taps: g.taps + (source === 'tap' ? 1 : 0), crits: g.crits + (critical ? 1 : 0) }
  if (broken) {
    if (g.layer < 3) { next.layer++; next.hp = HEALTH[next.core][next.layer] }
    else if (g.core < 2) { next.core++; next.layer = 0; next.hp = HEALTH[next.core][0] }
    else { next.won = true; next.hp = 0 }
  }
  return { game: next, impact: { damage, critical, broken, bonus, won: next.won } }
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export function restore(value: unknown): Game | null {
  if (!isRecord(value) || value.version !== 1 || typeof value.started !== 'boolean' || typeof value.won !== 'boolean') return null
  const integers = ['core', 'layer', 'hp', 'bits', 'laser', 'drones', 'crit', 'damage', 'taps', 'crits', 'earned'] as const
  for (const key of integers) if (typeof value[key] !== 'number' || !Number.isSafeInteger(value[key]) || value[key] < 0) return null
  if (typeof value.elapsed !== 'number' || !Number.isFinite(value.elapsed) || value.elapsed < 0 || value.elapsed > 31_536_000) return null
  const g = value as unknown as Game
  if (g.core > 2 || g.layer > 3 || g.laser > LIMITS.laser || g.drones > LIMITS.drones || g.crit > LIMITS.crit || g.crits > g.taps || g.bits > g.earned) return null
  if (g.earned > 300_000 || g.taps > 201_000) return null
  let spent = 0
  for (const kind of ['laser', 'drones', 'crit'] as const) for (let level = 0; level < g[kind]; level++) spent += price({ ...g, [kind]: level }, kind)
  if (g.earned - g.bits !== spent) return null
  if (g.hp > HEALTH[g.core][g.layer] || (!g.won && g.hp === 0) || (g.won && (g.core !== 2 || g.layer !== 3 || g.hp !== 0))) return null
  let previous = 0
  for (let c = 0; c <= g.core; c++) for (let l = 0; l < 4; l++) if (c < g.core || l < g.layer) previous += HEALTH[c][l]
  if (g.damage !== previous + HEALTH[g.core][g.layer] - g.hp || (!g.started && (g.damage !== 0 || g.elapsed !== 0))) return null
  return { version: 1, core: g.core, layer: g.layer, hp: g.hp, bits: g.bits,
    laser: g.laser, drones: g.drones, crit: g.crit, elapsed: g.elapsed,
    damage: g.damage, taps: g.taps, crits: g.crits, earned: g.earned,
    started: g.started, won: g.won }
}
