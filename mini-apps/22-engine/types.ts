import type { CareerProgress, CareerSave } from './career'
export type { CareerDynoEvidence, CareerProgress, CareerRunEvidence, CareerSave, CareerStageProgress } from './career'
export type Pair = readonly [string, string]
export type Language = 'ru' | 'en'
export type EngineSpec = {
  id: string; name: string; code: string; layout: string; cylinders: number; banks: number; rotors: number
  displacement: string; hp: number; redline: number; price: number; fuel: 'petrol' | 'diesel'; fuelExplicit?: boolean; bike: boolean; induction: 'na' | 'turbo' | 'twin' | 'quad'
}
export type PartSpec = {
  id: string; name: Pair; description: Pair; price: number
  power?: number; strength?: number; rpm?: number; cooling?: number; boostCap?: number; gears?: number; shiftTime?: number
  induction?: 'na' | 'turbo' | 'twin' | 'compound'; sound?: number
}
export type PartCategory = { id: string; name: Pair; parts: PartSpec[] }
export type FinishSpec = { id: string; name: Pair; color: string; price: number }
export type Tune = { boost: number; fuel: number; timing: number; limiter: number; idle: number; finalDrive: number; ratios: number[]; mapBoost: number[]; mapTiming: number[] }
export type Build = { parts: Record<string, string>; tune: Tune; finishes: Record<string, string>; art: 'clean' | 'classic'; health: number; nos: number }
export type GarageBuild = { id: string; name: string; engineId: string; build: Build; hp: number; created: number }
export type DynoPoint = { rpm: number; hp: number; torque: number; boost: number }
export type DynoResult = { hp: number; hpRpm: number; torque: number; torqueRpm: number; boost: number; reward: number; points: DynoPoint[]; engineId: string; date: number }
export type RunKind = '0-100' | '0-200' | 'top-speed'
export type RunResult = { kind: RunKind; value: number; reward: number; date: number }
export type Stats = { seconds: number; distance: number; starts: number; shifts: number; dynos: number; spent: number; earned: number; maxHp: number; maxSpeed: number; maxBoost: number; nosSeconds: number; repairs: number; runs: number }
export type GameSave = {
  version: 1; cash: number; selected: string; owned: string[]; builds: Record<string, Build>; inventory: Record<string, string[]>
  finishes: string[]; garage: GarageBuild[]; stats: Stats; claimed: string[]; gifts: number[]; lastDyno: DynoResult | null; bestDyno: Record<string, number>
  records: Partial<Record<RunKind, number>>; lastRun: RunResult | null; shopLevel: number; nosShot: number; dynoCooldown: number; career?: CareerSave
}
export type Telemetry = {
  mode: 'off' | 'cranking' | 'running' | 'broken'; rpm: number; speed: number; hp: number; torque: number; boost: number
  coolant: number; oil: number; egt: number; afr: number; oilPressure: number; knock: boolean; gear: number; automatic: boolean
  throttle: number; brake: number; nosActive: boolean; shifting: number; phase: number; flame: number; purge: number
  autoRev: boolean; launch: boolean; dyno: boolean; dynoProgress: number; dynoPoints: DynoPoint[]; cooldown: number
  run: RunKind | null; runTime: number; paused: boolean
}
export type InputState = { gas: boolean; brake: boolean; nos: boolean }
export type Performance = { hp: number; torque: number; safeBoost: number; boostCap: number; redline: number; cooling: number; gears: number; shiftTime: number; induction: string }
export type ActionResult = { ok: boolean; message: Pair }
export type Achievement = { id: string; name: Pair; description: Pair; reward: number; progress: (save: GameSave) => number }
export type Simulator = {
  save: GameSave; state: Telemetry; input: InputState; engine: EngineSpec; build: Build; performance: Performance; career: CareerProgress; notice: Pair | null; storageError: boolean
  step(dt: number): void; start(): ActionResult; shift(direction: number): ActionResult; setAutomatic(value: boolean): void
  setAutoRev(value: boolean): ActionResult; setLaunch(value: boolean): void; setPaused(value: boolean): void; purge(): ActionResult
  buyEngine(id: string): ActionResult; equipEngine(id: string): ActionResult; buyPart(category: string, id: string): ActionResult
  installPart(category: string, id: string): ActionResult; sellPart(category: string, id: string): ActionResult
  setTune(key: keyof Tune, value: number | number[]): ActionResult; preset(name: 'stock' | 'drag' | 'top'): ActionResult
  buyFinish(id: string, target: string): ActionResult; setArt(value: 'clean' | 'classic'): void; setShot(value: number): void
  refill(): ActionResult; repair(): ActionResult; upgradeShop(): ActionResult
  startDyno(): ActionResult; startRun(kind: RunKind): ActionResult; cancelRun(): void
  saveBuild(name: string): ActionResult; loadBuild(id: string): ActionResult; deleteBuild(id: string): ActionResult
  importBuild(text: string): ActionResult; exportBuild(id: string): string; claimAchievement(id: string): ActionResult; claimCareerStage(id: string): ActionResult
  persist(): void
}
