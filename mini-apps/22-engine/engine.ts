import { ACHIEVEMENTS, CATEGORIES, ENGINES, FINISHES, defaultBuild, defaultTune, estimate, getPart } from './data'
import type { ActionResult, Build, CareerDynoEvidence, CareerProgress, CareerSave, CareerStageProgress, DynoPoint, DynoResult, EngineSpec, GameSave, InputState, Pair, Performance, RunKind, Simulator, Stats, Telemetry, Tune } from './types'

const SAVE_KEY = 'portfolio:engine-lab:v1'
const CASH_LIMIT = 1e12
const RUN_KINDS: RunKind[] = ['0-100', '0-200', 'top-speed']
const GIFTS = [[120, 2000], [300, 4000], [600, 8000]] as const
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const number = (value: unknown, fallback: number, min = 0, max = CASH_LIMIT) => finite(value) ? clamp(value, min, max) : fallback
const strings = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : []
const approach = (value: number, target: number, rate: number, dt: number) => target + (value - target) * Math.exp(-rate * dt)
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const engineById = (id: unknown) => ENGINES.find(engine => engine.id === id)
const partById = (category: string, id: unknown) => typeof id === 'string' && CATEGORIES.find(item => item.id === category)?.parts.some(part => part.id === id) ? getPart(category, id) : undefined
const starter = () => ENGINES.find(engine => engine.id === 'hachi') ?? ENGINES[0]
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const partKey = (category: string, id: string) => `${category}:${id}`
const stockInventory = () => CATEGORIES.map(category => partKey(category.id, category.parts[0].id))
const CAREER_GAIN = 0.12
const CAREER_UPGRADE = 0.12
const CAREER_RUN_LIMIT = 30
const CAREER_STAGES: Omit<CareerStageProgress, 'progress' | 'status'>[] = [
  {
    id: 'first-start', title: ['Практика управления', 'Practice the controls'],
    description: ['Запустите двигатель, выберите ручную коробку, удерживайте газ и переключитесь под нагрузкой; затормозите на ходу.', 'Start the engine, select Manual, hold the throttle, shift under load, then brake while moving.'],
    hint: ['Сначала выберите «Механика». Удерживайте газ, переключитесь на следующую передачу, пока машина движется, затем затормозите.', 'Select Manual first. Hold the throttle, shift up while the car is moving, then brake.'],
    action: ['К двигателю', 'Open engine'], target: 'scene', reward: 200,
  },
  {
    id: 'baseline-dyno', title: ['Исходный замер', 'Baseline dyno'],
    description: ['Завершите безопасный замер при мощности не выше 105% заводской. Этот двигатель останется в карьере.', 'Complete a safe pull at no more than 105% of factory power. Use that engine for the rest of the career.'],
    hint: ['Начните со штатных деталей и настроек, состояние не ниже 95%. Запустите двигатель и включите стенд.', 'Begin with factory parts and settings, and at least 95% health. Start the engine, then start a dyno pull.'],
    action: ['К стенду', 'Open dyno'], target: 'dyno', reward: 300,
  },
  {
    id: 'upgrade', title: ['Установка деталей', 'Fit an upgrade'],
    description: ['Установите детали, которые добавляют не менее 5% мощности выбранному двигателю.', 'Fit parts that add at least 5% power to the baseline engine.'],
    hint: ['Для HACHI подойдут гоночные распредвалы за $620. Покупка сразу устанавливает деталь; один только звук не засчитывается.', 'HACHI can use the $620 race cams. Buying a part installs it; a sound-only change does not count.'],
    action: ['К деталям', 'Open parts'], target: 'build', reward: 400,
  },
  {
    id: 'safe-tune', title: ['Безопасная настройка', 'Set a safe tune'],
    description: ['Измените настройку двигателя, сохранив безопасные давление, смесь, зажигание и отсечку.', 'Change an engine setting while keeping boost, fuel mixture, ignition and the limiter within safe limits.'],
    hint: ['Для HACHI поставьте зажигание +2°, смесь 12,8 и отсечку 7 800. Если включены карты ЭБУ, проверьте каждую зону наддува и зажигания.', 'For HACHI, use +2° ignition, 12.8 AFR and a 7,800 rpm limiter. If ECU maps are enabled, check every boost and ignition zone.'],
    action: ['К настройке', 'Open tuning'], target: 'tuning', reward: 300,
  },
  {
    id: 'power-gain', title: ['Проверка мощности', 'Measure the gain'],
    description: ['Измерьте на том же двигателе прирост не менее 12% к исходному замеру, без детонации и повреждений.', 'Measure at least 12% more power on the same engine, without knock or damage.'],
    hint: ['Дождитесь готовности стенда и выполните новый замер. Состояние двигателя должно быть не ниже 95%.', 'Wait until the dyno is ready and complete another pull. Keep engine health at 95% or higher.'],
    action: ['К стенду', 'Open dyno'], target: 'dyno', reward: 600,
  },
  {
    id: 'speed-trial', title: ['Разгон 0–100', '0–100 trial'],
    description: ['Завершите разгон 0–100 км/ч не дольше 30 секунд на измеренной сборке, без NOS и повреждений.', 'Complete 0–100 km/h within 30 seconds using the measured build, without NOS or damage.'],
    hint: ['Выберите 0–100 и удерживайте газ. Автомат включается для заезда. После изменений деталей или настройки повторите стенд.', 'Choose 0–100 and hold the throttle. The run enables automatic shifting. If you change parts or tuning, repeat the dyno pull first.'],
    action: ['К испытаниям', 'Open trials'], target: 'dyno', reward: 800,
  },
  {
    id: 'save-build', title: ['Сохранение сборки', 'Save the final build'],
    description: ['Остановитесь и сохраните в гараже сборку, прошедшую стенд и разгон.', 'Stop and save the build that passed the dyno and acceleration tests to the garage.'],
    hint: ['Снизьте скорость и обороты, затем сохраните сборку с любым названием. Импорт не заменяет собственные испытания.', 'Stop and lower the rpm, then save the build with any name. Importing a build does not replace your own tests.'],
    action: ['В гараж', 'Open garage'], target: 'garage', reward: 400,
  },
  {
    id: 'qualification', title: ['Квалификация', 'Workshop qualification'],
    description: ['Подтвердите измеренный прирост, завершённый разгон и сохранённую конфигурацию.', 'Verify the measured power gain, completed acceleration test and saved configuration.'],
    hint: ['Получите итоговую награду. После завершения остаются доступны все двигатели, детали и достижения.', 'Claim the final reward. Every engine, part and sandbox achievement remains available after completion.'],
    action: ['К квалификации', 'Open qualification'], target: 'career', reward: 1200,
  },
]
const freshCareer = (): CareerSave => ({ version: 1, claimed: [], started: false, throttleSeconds: 0, shifted: false, braked: false, baseline: null, upgradeGain: 0, tuned: false, improved: null, trial: null, savedBuildId: null })
const careerConfiguration = (build: Build) => JSON.stringify([
  CATEGORIES.map(category => [category.id, build.parts[category.id]]),
  ['boost', 'fuel', 'timing', 'limiter', 'idle', 'finalDrive', 'ratios', 'mapBoost', 'mapTiming'].map(key => build.tune[key as keyof Tune]),
])
const careerTarget = (baseline: CareerDynoEvidence) => Math.ceil(baseline.hp * (1 + CAREER_GAIN))

function stats(): Stats {
  return { seconds: 0, distance: 0, starts: 0, shifts: 0, dynos: 0, spent: 0, earned: 0, maxHp: 0, maxSpeed: 0, maxBoost: 0, nosSeconds: 0, repairs: 0, runs: 0 }
}

function freshSave(): GameSave {
  const engine = starter()
  return {
    version: 1, cash: 12000, selected: engine.id, owned: [engine.id], builds: { [engine.id]: copy(defaultBuild(engine)) },
    inventory: { [engine.id]: stockInventory(), ...Object.fromEntries(CATEGORIES.map(category => [category.id, [category.parts[0].id]])) },
    finishes: FINISHES.filter(finish => finish.price === 0).map(finish => finish.id), garage: [], stats: stats(), claimed: [], gifts: [],
    lastDyno: null, bestDyno: {}, records: {}, lastRun: null, shopLevel: 0, nosShot: 25, dynoCooldown: 0, career: freshCareer(),
  }
}

function telemetry(health: number): Telemetry {
  return {
    mode: health > 0 ? 'off' : 'broken', rpm: 0, speed: 0, hp: 0, torque: 0, boost: 0,
    coolant: 24, oil: 24, egt: 24, afr: 0, oilPressure: 0, knock: false, gear: 0, automatic: true,
    throttle: 0, brake: 0, nosActive: false, shifting: 0, phase: 0, flame: 0, purge: 0,
    autoRev: false, launch: true, dyno: false, dynoProgress: 0, dynoPoints: [], cooldown: 0, run: null, runTime: 0, paused: false,
  }
}

/** Game formulas are authored for this browser simulation, not recovered vehicle physics. */
export class EngineSimulation implements Simulator {
  save: GameSave
  state: Telemetry
  input: InputState = { gas: false, brake: false, nos: false }
  notice: Pair | null = null
  storageError = false
  private storage: StorageLike | null = null
  private crankTime = 0
  private clock = 0
  private saveTime = 0
  private dynoTime = 0
  private dynoSample = 0
  private runStarted = false
  private runWaiting = 0
  private runPeak = 0
  private runCareerEligible = false
  private runCareerSafe = false
  private runCareerEngineId = ''
  private runCareerBuild: Build | null = null
  private previousThrottle = 0
  private sequence = 0
  private testHealth = 0
  private testSafe = false
  private testConfiguration = ''
  private temperatures = new Map<string, Pick<Telemetry, 'coolant' | 'oil' | 'egt'>>()
  private dynoCareerStage: 'baseline-dyno' | 'power-gain' | null = null
  private dynoCareerSafe = false
  private dynoCareerEngineId = ''
  private dynoCareerBuild: Build | null = null

  constructor(initialSave?: GameSave | StorageLike | null, storage?: StorageLike | null) {
    this.save = freshSave()
    try {
      const isStorage = initialSave != null && typeof (initialSave as StorageLike).getItem === 'function'
      this.storage = isStorage ? initialSave as StorageLike : storage === undefined ? (initialSave === null || typeof localStorage === 'undefined' ? null : localStorage) : storage
      if (initialSave && !isStorage) {
        const candidate = initialSave as GameSave
        if (!record(candidate) || candidate.version !== 1) throw new Error('Invalid save')
        this.save = this.hydrate(initialSave as unknown as Record<string, unknown>)
      }
      const text = initialSave && !isStorage ? null : this.storage?.getItem(SAVE_KEY)
      if (text) {
        if (text.length > 2_000_000) throw new Error('Save too large')
        const data: unknown = JSON.parse(text)
        if (!record(data) || data.version !== 1) throw new Error('Invalid save')
        this.save = this.hydrate(data)
      }
    } catch {
      this.storageError = true
      this.notice = ['Не удалось прочитать сохранение. Начата локальная сессия.', 'Could not read the save. A local session was started.']
    }
    this.syncInventoryView(this.save.selected)
    this.state = telemetry(this.build.health)
    this.state.cooldown = this.save.dynoCooldown
  }

  get engine(): EngineSpec { return engineById(this.save.selected) ?? starter() }
  get build(): Build { return this.save.builds[this.engine.id] }
  get performance(): Performance { return estimate(this.engine, this.build) }
  get career(): CareerProgress {
    const career = this.save.career ??= freshCareer()
    const claimedCount = Math.min(CAREER_STAGES.length, career.claimed.length)
    const progress = CAREER_STAGES.map(stage => {
      switch (stage.id) {
        case 'first-start': return career.started ? (Math.min(2, career.throttleSeconds) / 2 + Number(career.shifted) + Number(career.braked)) / 3 : 0
        case 'baseline-dyno': return career.baseline ? 1 : 0
        case 'upgrade': return clamp(career.upgradeGain / CAREER_UPGRADE, 0, 1)
        case 'safe-tune': return career.tuned && career.baseline?.engineId === this.engine.id && this.safeCareerTune(this.build, this.engine) ? 1 : 0
        case 'power-gain': return career.improved && career.baseline ? clamp(career.improved.hp / careerTarget(career.baseline), 0, 1) : 0
        case 'speed-trial': return career.trial ? 1 : 0
        case 'save-build': return career.savedBuildId && this.save.garage.some(build => build.id === career.savedBuildId) ? 1 : 0
        case 'qualification': return career.baseline && career.upgradeGain >= CAREER_UPGRADE && career.tuned && career.improved && career.improved.hp >= careerTarget(career.baseline) && career.trial && career.savedBuildId && this.save.garage.some(build => build.id === career.savedBuildId) ? 1 : 0
        default: return 0
      }
    })
    const stages = CAREER_STAGES.map((stage, index): CareerStageProgress => ({
      ...stage,
      progress: clamp(progress[index], 0, 1),
      status: index < claimedCount ? 'claimed' : index > claimedCount ? 'locked' : progress[index] >= 1 ? 'ready' : 'active',
    }))
    const completed = claimedCount >= CAREER_STAGES.length
    return {
      stages,
      current: completed ? null : stages[claimedCount] ?? null,
      completed,
      completedCount: claimedCount,
      total: CAREER_STAGES.length,
    }
  }

  private careerStageIsActive(id: string): boolean {
    const claimed = this.save.career?.claimed ?? []
    return CAREER_STAGES[claimed.length]?.id === id
  }

  private careerUpgradeGain(build: Build, engineId: string): number {
    const baseline = this.save.career?.baseline
    const engine = engineById(engineId)
    if (!baseline || !engine || baseline.engineId !== engineId) return 0
    const baselinePower = estimate(engine, baseline.build).hp
    const partsOnly = copy(build)
    partsOnly.tune = copy(baseline.build.tune)
    partsOnly.health = 100
    return baselinePower > 0 ? estimate(engine, partsOnly).hp / baselinePower - 1 : 0
  }

  private safeCareerTune(build: Build, engine: EngineSpec): boolean {
    const performance = estimate(engine, build)
    const tune = build.tune
    const safeFuel = engine.fuel === 'diesel' ? tune.fuel >= 16 : tune.fuel <= 13.6
    const mapsEnabled = ['standalone', 'motorsport'].includes(build.parts.ecu)
    const boostZones = mapsEnabled ? tune.mapBoost : [100]
    const timingZones = mapsEnabled ? tune.mapTiming : [0]
    const safeBoost = performance.induction === 'na' || boostZones.every(zone => Math.min(performance.boostCap, tune.boost * zone / 100) <= performance.safeBoost + 0.02)
    const safeTiming = timingZones.every(zone => tune.timing + zone <= 2)
    return safeFuel && safeBoost && safeTiming && tune.limiter <= performance.redline && build.health >= 95
  }

  private recordCareerUpgrade(changed: boolean): void {
    const career = this.save.career
    if (!changed || !career?.baseline || !this.careerStageIsActive('upgrade') || career.baseline.engineId !== this.engine.id) return
    career.upgradeGain = Math.max(career.upgradeGain, this.careerUpgradeGain(this.build, this.engine.id))
  }

  private recordCareerTune(previous: Tune): void {
    const career = this.save.career
    if (!career?.baseline || !this.careerStageIsActive('safe-tune') || career.baseline.engineId !== this.engine.id) return
    const meaningfulChange = (['boost', 'fuel', 'timing', 'limiter', 'mapBoost', 'mapTiming'] as const)
      .some(key => JSON.stringify(previous[key]) !== JSON.stringify(this.build.tune[key]))
    if (!meaningfulChange) return
    career.tuned = this.safeCareerTune(this.build, this.engine)
  }

  private emit(ok: boolean, ru: string, en: string, save = false): ActionResult {
    this.notice = [ru, en]
    if (save) this.persist()
    return { ok, message: this.notice }
  }

  private locked(): boolean { return this.state.dyno || this.state.run !== null }

  private canModify(): boolean {
    return !this.locked() && this.state.mode !== 'cranking' && this.state.speed < 0.5 && this.state.rpm <= 1200
  }

  private modificationError(): ActionResult {
    return this.locked()
      ? this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.')
      : this.emit(false, 'Остановитесь и снизьте обороты до 1 200.', 'Stop and lower engine speed to 1,200 rpm.')
  }

  private pay(cost: number): boolean {
    if (!finite(cost) || cost < 0 || !finite(this.save.cash) || this.save.cash < cost || this.save.cash > CASH_LIMIT) return false
    this.save.cash -= cost
    this.save.stats.spent = Math.min(CASH_LIMIT, this.save.stats.spent + cost)
    return true
  }

  private earn(amount: number): void {
    if (!finite(amount) || amount <= 0 || !finite(this.save.cash) || this.save.cash < 0) return
    const credit = Math.min(amount, CASH_LIMIT - this.save.cash)
    this.save.cash += credit
    this.save.stats.earned = Math.min(CASH_LIMIT, this.save.stats.earned + credit)
  }

  private inventory(engineId = this.engine.id): string[] { return this.save.inventory[engineId] ?? [] }

  private syncInventoryView(engineId: string): void {
    const owned = new Set(this.save.inventory[engineId] ?? [])
    for (const category of CATEGORIES) {
      this.save.inventory[category.id] = category.parts
        .filter(part => owned.has(partKey(category.id, part.id)))
        .map(part => part.id)
    }
  }

  private normalizedTune(raw: unknown, engine: EngineSpec, parts: Record<string, string>): Tune {
    const defaults = defaultTune(engine)
    const data = record(raw) ? raw : {}
    const build = { ...defaultBuild(engine), parts, tune: defaults }
    const performance = estimate(engine, build)
    const gears = Math.round(clamp(performance.gears, 1, 10))
    const fallbackRatios = this.gearRatios(gears)
    const array = (value: unknown, fallback: number[], size: number, min: number, max: number) => Array.from({ length: size }, (_, index) => number(Array.isArray(value) ? value[index] : undefined, fallback[index] ?? fallback[fallback.length - 1], min, max))
    return {
      boost: number(data.boost, defaults.boost, 0, Math.max(0, performance.boostCap)),
      fuel: number(data.fuel, defaults.fuel, engine.fuel === 'diesel' ? 14 : 10, engine.fuel === 'diesel' ? 25 : 18), timing: number(data.timing, defaults.timing, -10, 12),
      limiter: number(data.limiter, defaults.limiter, Math.min(3000, engine.redline), Math.min(22000, Math.max(engine.redline, performance.redline) + 2000)),
      idle: number(data.idle, defaults.idle, 600, 1800), finalDrive: number(data.finalDrive, defaults.finalDrive, 2, 6),
      ratios: array(data.ratios, gears === defaults.ratios.length ? defaults.ratios : fallbackRatios, gears, 0.35, 6),
      mapBoost: array(data.mapBoost, defaults.mapBoost, 3, 40, 150), mapTiming: array(data.mapTiming, defaults.mapTiming, 3, -8, 8),
    }
  }

  private normalizedBuild(raw: unknown, engine: EngineSpec): Build {
    const defaults = copy(defaultBuild(engine))
    const data = record(raw) ? raw : {}
    const parts = record(data.parts) ? data.parts : {}
    for (const category of CATEGORIES) {
      if (partById(category.id, parts[category.id])) defaults.parts[category.id] = parts[category.id] as string
    }
    defaults.tune = this.normalizedTune(data.tune, engine, defaults.parts)
    if (record(data.finishes)) {
      for (const target of Object.keys(defaults.finishes)) {
        const id = data.finishes[target]
        if (FINISHES.some(finish => finish.id === id)) defaults.finishes[target] = id as string
      }
    }
    defaults.art = data.art === 'classic' ? 'classic' : 'clean'
    defaults.health = number(data.health, 100, 0, 100)
    defaults.nos = number(data.nos, 100, 0, 100)
    return defaults
  }

  private hydrate(data: Record<string, unknown>): GameSave {
    const save = freshSave()
    save.cash = number(data.cash, 12000)
    save.owned = [...new Set([starter().id, ...strings(data.owned).filter(id => engineById(id))])]
    save.selected = typeof data.selected === 'string' && save.owned.includes(data.selected) ? data.selected : starter().id
    save.finishes = [...new Set([...save.finishes, ...strings(data.finishes).filter(id => FINISHES.some(finish => finish.id === id))])]
    const builds = record(data.builds) ? data.builds : {}
    const inventory = record(data.inventory) ? data.inventory : {}
    const validParts = new Set(CATEGORIES.flatMap(category => category.parts.map(part => partKey(category.id, part.id))))
    for (const id of save.owned) {
      const engine = engineById(id)!
      save.inventory[id] = [...new Set([...stockInventory(), ...strings(inventory[id]).filter(part => validParts.has(part))])]
      const build = this.normalizedBuild(builds[id], engine)
      for (const category of CATEGORIES) {
        if (!save.inventory[id].includes(partKey(category.id, build.parts[category.id]))) build.parts[category.id] = category.parts[0].id
      }
      build.tune = this.normalizedTune(build.tune, engine, build.parts)
      for (const target of Object.keys(build.finishes)) {
        if (!save.finishes.includes(build.finishes[target])) build.finishes[target] = defaultBuild(engine).finishes[target]
      }
      save.builds[id] = build
    }
    const rawStats = record(data.stats) ? data.stats : {}
    for (const key of Object.keys(save.stats) as (keyof Stats)[]) save.stats[key] = number(rawStats[key], 0)
    save.claimed = strings(data.claimed).filter(id => ACHIEVEMENTS.some(achievement => achievement.id === id))
    save.gifts = Array.isArray(data.gifts) ? [...new Set(data.gifts.filter((value): value is number => finite(value) && GIFTS.some(gift => gift[0] === value)))] : []
    save.shopLevel = Math.floor(number(data.shopLevel, 0, 0, 10))
    save.dynoCooldown = number(data.dynoCooldown, 0, 0, 20)
    const shot = finite(data.nosShot) && data.nosShot <= 1 ? data.nosShot * 100 : data.nosShot
    save.nosShot = [25, 50, 90].includes(shot as number) ? shot as number : 25
    if (record(data.bestDyno)) for (const engine of ENGINES) save.bestDyno[engine.id] = number(data.bestDyno[engine.id], 0, 0, 100000)
    if (record(data.records)) for (const kind of RUN_KINDS) {
      const value = data.records[kind]
      if (finite(value) && value > 0 && value <= (kind === 'top-speed' ? 900 : 120)) save.records[kind] = value
    }
    save.lastRun = this.readRun(data.lastRun)
    save.lastDyno = this.readDyno(data.lastDyno)
    const ids = new Set<string>()
    if (Array.isArray(data.garage)) for (const raw of data.garage.slice(0, 24)) {
      if (!record(raw) || typeof raw.id !== 'string' || !raw.id || raw.id.length > 100 || ids.has(raw.id)) continue
      const engine = engineById(raw.engineId)
      if (!engine || !this.validConfig(raw.build, engine)) continue
      const build = this.normalizedBuild(raw.build, engine)
      save.garage.push({ id: raw.id, name: typeof raw.name === 'string' ? raw.name.slice(0, 64) : engine.name, engineId: engine.id, build, hp: estimate(engine, build).hp, created: number(raw.created, 0) })
      ids.add(raw.id)
    }
    const careerData = record(data.career) ? data.career : {}
    const career = freshCareer()
    const claimedCareer = new Set(strings(careerData.claimed))
    for (const stage of CAREER_STAGES) {
      if (!claimedCareer.has(stage.id)) break
      career.claimed.push(stage.id)
    }
    career.started = careerData.started === true || save.stats.starts > 0
    career.throttleSeconds = number(careerData.throttleSeconds, 0, 0, 2)
    career.shifted = careerData.shifted === true
    career.braked = careerData.braked === true
    career.baseline = this.readCareerDyno(careerData.baseline)
    career.upgradeGain = number(careerData.upgradeGain, 0, 0, 10)
    career.tuned = careerData.tuned === true
    career.improved = this.readCareerDyno(careerData.improved)
    if (record(careerData.trial) && careerData.trial.kind === '0-100' && finite(careerData.trial.value) && careerData.trial.value > 0 && careerData.trial.value <= CAREER_RUN_LIMIT) {
      const engine = engineById(careerData.trial.engineId)
      if (engine && this.validConfig(careerData.trial.build, engine)) {
        career.trial = { engineId: engine.id, build: this.normalizedBuild(careerData.trial.build, engine), kind: '0-100', value: careerData.trial.value }
      }
    }
    const savedId = careerData.savedBuildId
    if (typeof savedId === 'string' && save.garage.some(build => build.id === savedId)) career.savedBuildId = savedId
    save.career = career
    return save
  }

  private readRun(raw: unknown): GameSave['lastRun'] {
    if (!record(raw) || !RUN_KINDS.includes(raw.kind as RunKind) || !finite(raw.value) || raw.value <= 0 || raw.value > (raw.kind === 'top-speed' ? 900 : 120)) return null
    return { kind: raw.kind as RunKind, value: raw.value, reward: number(raw.reward, 0, 0, 100000), date: number(raw.date, 0) }
  }

  private readDyno(raw: unknown): DynoResult | null {
    if (!record(raw) || !engineById(raw.engineId) || !Array.isArray(raw.points) || raw.points.length < 2) return null
    const points: DynoPoint[] = []
    for (const point of raw.points.slice(0, 200)) {
      if (!record(point) || !finite(point.rpm) || !finite(point.hp) || !finite(point.torque) || !finite(point.boost) || point.rpm <= 0 || point.rpm > 25000 || point.hp < 0 || point.hp > 100000 || point.torque < 0 || point.torque > 1e6 || point.boost < 0 || point.boost > 20) return null
      if (points.length && point.rpm <= points[points.length - 1].rpm) return null
      points.push({ rpm: point.rpm, hp: point.hp, torque: point.torque, boost: point.boost })
    }
    const hp = points.reduce((best, point) => point.hp > best.hp ? point : best)
    const torque = points.reduce((best, point) => point.torque > best.torque ? point : best)
    return { hp: hp.hp, hpRpm: hp.rpm, torque: torque.torque, torqueRpm: torque.rpm, boost: Math.max(...points.map(point => point.boost)), reward: number(raw.reward, 0, 0, 100000), points, engineId: raw.engineId as string, date: number(raw.date, 0) }
  }

  private readCareerDyno(raw: unknown): CareerDynoEvidence | null {
    if (!record(raw) || typeof raw.engineId !== 'string' || !finite(raw.hp) || raw.hp <= 0 || raw.hp > 100000) return null
    const engine = engineById(raw.engineId)
    if (!engine || !this.validConfig(raw.build, engine)) return null
    return { engineId: engine.id, build: this.normalizedBuild(raw.build, engine), hp: raw.hp }
  }

  private gearRatios(gears: number): number[] {
    return Array.from({ length: gears }, (_, index) => 3.6 * Math.pow(0.21, index / Math.max(1, gears - 1)))
  }

  private refreshBuild(resetRatios = false): void {
    if (resetRatios) this.build.tune.ratios = this.gearRatios(this.performance.gears)
    this.build.tune = this.normalizedTune(this.build.tune, this.engine, this.build.parts)
    this.state.gear = Math.min(this.state.gear, this.performance.gears)
    if (this.build.health <= 0) this.state.mode = 'broken'
  }

  start(): ActionResult {
    if (this.locked()) return this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.')
    if (this.state.paused) return this.emit(false, 'Сначала продолжите симуляцию.', 'Resume the simulation first.')
    if (this.build.health <= 0 || this.state.mode === 'broken') return this.emit(false, 'Двигатель сломан. Нужен ремонт.', 'The engine is broken. Repair it first.')
    if (this.state.mode === 'cranking') return this.emit(false, 'Стартер уже работает.', 'The engine is already cranking.')
    if (this.state.mode === 'running') {
      this.state.mode = 'off'
      this.state.autoRev = false
      this.releaseInputs()
      return this.emit(true, 'Двигатель остановлен.', 'Engine stopped.', true)
    }
    this.crankTime = 0
    this.state.mode = 'cranking'
    this.state.gear = 0
    this.state.autoRev = false
    return this.emit(true, 'Запуск двигателя…', 'Cranking engine…')
  }

  shift(direction: number): ActionResult {
    if (this.state.dyno) return this.emit(false, 'Сначала завершите замер.', 'Finish the dyno pull first.')
    if (this.state.paused) return this.emit(false, 'Сначала продолжите симуляцию.', 'Resume the simulation first.')
    if (!finite(direction) || direction === 0) return this.emit(false, 'Недопустимая передача.', 'Invalid shift.')
    if (this.state.mode !== 'running') return this.emit(false, 'Сначала запустите двигатель.', 'Start the engine first.')
    if (this.state.shifting > 0) return this.emit(false, 'Передача переключается.', 'A shift is already in progress.')
    const next = this.state.gear + Math.sign(direction)
    if (next < 0 || next > this.performance.gears) return this.emit(false, 'Достигнут предел коробки.', 'No further gear is available.')
    if (next > 0 && this.roadRpm(this.state.speed, next) > this.build.tune.limiter * 1.04) return this.emit(false, 'Понижение превысит отсечку.', 'That downshift would over-rev the engine.')
    this.state.automatic = false
    this.state.autoRev = false
    this.changeGear(next, true)
    return this.emit(true, next ? `Передача ${next}.` : 'Нейтраль.', next ? `Gear ${next}.` : 'Neutral.')
  }

  private changeGear(gear: number, manual = false): void {
    const previousGear = this.state.gear
    this.state.gear = gear
    this.state.shifting = clamp(this.performance.shiftTime, 0.06, 1.2)
    this.state.hp = 0
    this.state.torque = 0
    this.save.stats.shifts++
    if (manual && previousGear > 0 && gear > 0 && this.state.speed >= 5 && this.state.throttle >= 0.35 && this.careerStageIsActive('first-start') && this.save.career) {
      this.save.career.shifted = true
      this.persist()
    }
    if (this.state.rpm > 3000) this.state.flame = 0.7
  }

  setAutomatic(value: boolean): void {
    if (this.state.dyno) { this.emit(false, 'Сначала завершите замер.', 'Finish the dyno pull first.'); return }
    this.state.automatic = Boolean(value)
    this.emit(true, value ? 'Автоматическое переключение.' : 'Ручное переключение.', value ? 'Automatic transmission.' : 'Manual transmission.')
  }

  setAutoRev(value: boolean): ActionResult {
    if (this.locked()) return this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.')
    if (value && (this.state.paused || this.state.speed >= 0.5 || this.build.health <= 0)) return this.emit(false, 'Для автогаза остановитесь и проверьте двигатель.', 'Stop and repair the engine before using auto rev.')
    if (value && this.state.mode === 'off') this.start()
    this.state.autoRev = Boolean(value)
    if (value) { this.state.gear = 0; this.releaseInputs() }
    return this.emit(true, value ? 'Автогаз включён.' : 'Автогаз выключен.', value ? 'Auto rev on.' : 'Auto rev off.')
  }

  setLaunch(value: boolean): void {
    if (this.state.dyno) { this.emit(false, 'Сначала завершите замер.', 'Finish the dyno pull first.'); return }
    this.state.launch = Boolean(value)
    this.emit(true, value ? 'Launch control включён.' : 'Launch control выключен.', value ? 'Launch control on.' : 'Launch control off.')
  }

  private releaseInputs(): void { this.input.gas = false; this.input.brake = false; this.input.nos = false; this.state.nosActive = false }

  setPaused(value: boolean): void {
    this.state.paused = Boolean(value)
    this.releaseInputs()
    this.state.throttle = 0
    this.state.brake = 0
    this.previousThrottle = 0
    if (value) this.persist()
  }

  purge(): ActionResult {
    if (this.state.paused || this.state.dyno) return this.emit(false, 'Сейчас продувка недоступна.', 'Purge is unavailable right now.')
    if (this.state.purge > 0) return this.emit(false, 'Продувка уже идёт.', 'Purge is already active.')
    if (this.build.nos < 1) return this.emit(false, 'Баллон NOS пуст.', 'The NOS bottle is empty.')
    this.build.nos -= 1
    this.state.purge = 1
    return this.emit(true, 'Продувка NOS.', 'NOS purge.', true)
  }

  buyEngine(id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const engine = engineById(id)
    if (!engine) return this.emit(false, 'Двигатель не найден.', 'Engine not found.')
    if (this.save.owned.includes(id)) return this.emit(false, 'Этот двигатель уже куплен.', 'You already own this engine.')
    if (!this.pay(engine.price)) return this.emit(false, 'Недостаточно денег.', 'Not enough cash.')
    this.save.owned.push(id)
    this.save.builds[id] = copy(defaultBuild(engine))
    this.save.inventory[id] = stockInventory()
    this.selectEngine(id)
    return this.emit(true, `${engine.name}: куплен и выбран.`, `${engine.name}: purchased and selected.`, true)
  }

  equipEngine(id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    if (!engineById(id) || !this.save.owned.includes(id)) return this.emit(false, 'Сначала купите двигатель.', 'Buy this engine first.')
    this.selectEngine(id)
    return this.emit(true, `${this.engine.name}: выбран.`, `${this.engine.name}: selected.`, true)
  }

  private selectEngine(id: string): void {
    this.temperatures.set(this.engine.id, { coolant: this.state.coolant, oil: this.state.oil, egt: this.state.egt })
    const temperatures = this.temperatures.get(id)
    const cooldown = this.state.cooldown
    const automatic = this.state.automatic
    const launch = this.state.launch
    const paused = this.state.paused
    this.save.selected = id
    this.syncInventoryView(id)
    this.state = { ...telemetry(this.build.health), ...temperatures, cooldown, automatic, launch, paused }
    this.releaseInputs()
    this.crankTime = 0
  }

  buyPart(category: string, id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const part = partById(category, id)
    if (!part) return this.emit(false, 'Деталь не найдена.', 'Part not found.')
    if (this.inventory().includes(partKey(category, id))) return this.emit(false, 'Деталь уже куплена. Можно установить её.', 'You already own this part. Install it from the list.')
    if (!this.pay(part.price)) return this.emit(false, 'Недостаточно денег.', 'Not enough cash.')
    this.save.inventory[this.engine.id].push(partKey(category, id))
    this.syncInventoryView(this.engine.id)
    this.build.parts[category] = id
    this.refreshBuild(category === 'gearbox')
    this.recordCareerUpgrade(true)
    return this.emit(true, 'Деталь куплена и установлена.', 'Part purchased and installed.', true)
  }

  installPart(category: string, id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    if (!partById(category, id)) return this.emit(false, 'Деталь не найдена.', 'Part not found.')
    if (!this.inventory().includes(partKey(category, id))) return this.emit(false, 'Сначала купите деталь для этого двигателя.', 'Buy this part for this engine first.')
    const changed = this.build.parts[category] !== id
    this.build.parts[category] = id
    this.refreshBuild(changed && category === 'gearbox')
    this.recordCareerUpgrade(changed)
    return this.emit(true, 'Деталь установлена.', 'Part installed.', true)
  }

  sellPart(category: string, id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const group = CATEGORIES.find(item => item.id === category)
    const part = partById(category, id)
    if (!group || !part || !this.inventory().includes(partKey(category, id))) return this.emit(false, 'У вас нет этой детали.', 'You do not own this part.')
    if (id === group.parts[0].id || part.price <= 0) return this.emit(false, 'Заводская деталь не продаётся.', 'Factory parts cannot be sold.')
    if (!finite(this.save.cash) || this.save.cash < 0 || this.save.cash > CASH_LIMIT) return this.emit(false, 'Некорректный баланс.', 'The cash balance is invalid.')
    this.save.inventory[this.engine.id] = this.inventory().filter(item => item !== partKey(category, id))
    this.syncInventoryView(this.engine.id)
    const wasInstalled = this.build.parts[category] === id
    if (wasInstalled) this.build.parts[category] = group.parts[0].id
    const refund = Math.floor(part.price * 0.5)
    this.earn(refund)
    this.refreshBuild(wasInstalled && category === 'gearbox')
    return this.emit(true, `Деталь продана: +$${refund}.`, `Part sold: +$${refund}.`, true)
  }

  setTune(key: keyof Tune, value: number | number[]): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const keys: (keyof Tune)[] = ['boost', 'fuel', 'timing', 'limiter', 'idle', 'finalDrive', 'ratios', 'mapBoost', 'mapTiming']
    if (!keys.includes(key)) return this.emit(false, 'Неизвестная настройка.', 'Unknown tuning setting.')
    const arrayKey = key === 'ratios' || key === 'mapBoost' || key === 'mapTiming'
    if (arrayKey ? !Array.isArray(value) || value.length !== (key === 'ratios' ? this.performance.gears : 3) || value.some(item => !finite(item)) : !finite(value)) return this.emit(false, 'Введите конечные числа для всех значений.', 'Enter finite numbers for every value.')
    const previous = copy(this.build.tune)
    this.build.tune = this.normalizedTune({ ...this.build.tune, [key]: Array.isArray(value) ? [...value] : value }, this.engine, this.build.parts)
    this.recordCareerTune(previous)
    return this.emit(true, 'Настройка применена.', 'Tune updated.', true)
  }

  preset(name: 'stock' | 'drag' | 'top'): ActionResult {
    if (!this.canModify()) return this.modificationError()
    if (!['stock', 'drag', 'top'].includes(name)) return this.emit(false, 'Пресет не найден.', 'Preset not found.')
    const tune = this.build.tune
    const previous = copy(tune)
    tune.ratios = this.gearRatios(this.performance.gears).map((ratio, index) => name === 'drag' ? ratio * (1 - 0.08 * index / Math.max(1, this.performance.gears - 1)) : name === 'top' ? ratio * 0.9 : ratio)
    tune.finalDrive = name === 'drag' ? 4.8 : name === 'top' ? 3.05 : defaultTune(this.engine).finalDrive
    this.refreshBuild()
    this.recordCareerTune(previous)
    return this.emit(true, 'Передаточные числа обновлены.', 'Gear ratios updated.', true)
  }

  buyFinish(id: string, target: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const finish = FINISHES.find(item => item.id === id)
    if (!finish || !Object.hasOwn(this.build.finishes, target)) return this.emit(false, 'Отделка или узел не найдены.', 'Finish or component not found.')
    if (!this.save.finishes.includes(id)) {
      if (!this.pay(finish.price)) return this.emit(false, 'Недостаточно денег.', 'Not enough cash.')
      this.save.finishes.push(id)
    }
    this.build.finishes[target] = id
    return this.emit(true, 'Отделка применена.', 'Finish applied.', true)
  }

  setArt(value: 'clean' | 'classic'): void {
    if (!this.canModify()) { this.modificationError(); return }
    if (value !== 'clean' && value !== 'classic') { this.emit(false, 'Неизвестный вид.', 'Unknown art mode.'); return }
    this.build.art = value
    this.emit(true, 'Вид двигателя изменён.', 'Engine art updated.', true)
  }

  setShot(value: number): void {
    if (this.locked()) { this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.'); return }
    const shot = value <= 1 ? value * 100 : value
    if (![25, 50, 90].includes(shot)) { this.emit(false, 'Выберите 25%, 50% или 90%.', 'Choose a 25%, 50% or 90% shot.'); return }
    this.save.nosShot = shot
    this.emit(true, 'Дозировка NOS изменена.', 'NOS shot updated.', true)
  }

  refill(): ActionResult {
    if (this.locked() || this.input.nos) return this.emit(false, 'Сначала завершите испытание и отпустите NOS.', 'Finish the run and release NOS first.')
    if (this.build.nos >= 100) return this.emit(false, 'Баллон уже полный.', 'The NOS bottle is already full.')
    if (!this.pay(100)) return this.emit(false, 'Для заправки нужно $100.', 'A refill costs $100.')
    this.build.nos = 100
    return this.emit(true, 'Баллон NOS заправлен: $100.', 'NOS bottle refilled: $100.', true)
  }

  repair(): ActionResult {
    if (!this.canModify()) return this.modificationError()
    if (this.build.health >= 100) return this.emit(false, 'Ремонт не требуется.', 'No repair is needed.')
    const cost = Math.ceil(100 - this.build.health) * 35
    if (!this.pay(cost)) return this.emit(false, `На ремонт нужно $${cost}.`, `Repair costs $${cost}.`)
    this.build.health = 100
    this.save.stats.repairs++
    if (this.state.mode === 'broken') this.state.mode = 'off'
    this.state.knock = false
    return this.emit(true, `Двигатель отремонтирован: $${cost}.`, `Engine repaired: $${cost}.`, true)
  }

  upgradeShop(): ActionResult {
    if (this.save.shopLevel >= 10) return this.emit(false, 'Мастерская уже улучшена до предела.', 'The shop is already fully upgraded.')
    const cost = Math.round(1000 * (this.save.shopLevel + 1) ** 1.65)
    if (!this.pay(cost)) return this.emit(false, `Для улучшения нужно $${cost}.`, `The shop upgrade costs $${cost}.`)
    this.save.shopLevel++
    return this.emit(true, `Мастерская: уровень ${this.save.shopLevel}.`, `Shop level ${this.save.shopLevel}.`, true)
  }

  startDyno(): ActionResult {
    if (this.locked()) return this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.')
    if (this.state.paused || this.state.mode !== 'running') return this.emit(false, 'Сначала запустите двигатель.', 'Start the engine first.')
    if (this.state.speed >= 0.5) return this.emit(false, 'Перед замером остановитесь.', 'Stop before starting the dyno pull.')
    if (this.state.cooldown > 0) return this.emit(false, `Стенд будет готов через ${Math.ceil(this.state.cooldown)} с.`, `The dyno will be ready in ${Math.ceil(this.state.cooldown)} s.`)
    this.releaseInputs()
    this.state.autoRev = false
    this.state.dyno = true
    this.state.dynoProgress = 0
    this.state.dynoPoints = []
    this.state.shifting = 0
    this.state.gear = Math.min(4, this.performance.gears)
    this.state.boost = 0
    this.state.rpm = Math.max(this.build.tune.idle, this.build.tune.limiter * 0.25)
    this.dynoTime = 0
    this.dynoSample = 0
    this.dynoCareerStage = this.careerStageIsActive('baseline-dyno') && !this.save.career?.baseline
      ? 'baseline-dyno'
      : this.careerStageIsActive('power-gain') && Boolean(this.save.career?.baseline) ? 'power-gain' : null
    this.dynoCareerSafe = this.build.health >= 95
    this.dynoCareerEngineId = this.engine.id
    this.dynoCareerBuild = copy(this.build)
    return this.emit(true, 'Стенд: замер начат.', 'Dyno pull started.')
  }

  startRun(kind: RunKind): ActionResult {
    if (!RUN_KINDS.includes(kind)) return this.emit(false, 'Испытание не найдено.', 'Run not found.')
    if (this.locked()) return this.emit(false, 'Сначала завершите испытание.', 'Finish the run first.')
    if (this.state.paused || this.build.health <= 0) return this.emit(false, 'Продолжите симуляцию и отремонтируйте двигатель.', 'Resume the simulation and repair the engine first.')
    if (this.state.speed >= 0.5) return this.emit(false, 'Перед заездом остановитесь.', 'Stop before starting a run.')
    if (this.state.cooldown > 0) return this.emit(false, `Следующее испытание через ${Math.ceil(this.state.cooldown)} с.`, `The next test is available in ${Math.ceil(this.state.cooldown)} s.`)
    this.releaseInputs()
    this.state.speed = 0
    this.state.rpm = this.state.mode === 'running' ? this.build.tune.idle : 0
    this.state.boost = 0
    this.state.throttle = 0
    this.state.brake = 0
    this.state.shifting = 0
    this.state.gear = 1
    this.state.autoRev = false
    this.state.automatic = true
    if (this.state.mode === 'off') { this.state.mode = 'cranking'; this.crankTime = 0 }
    this.state.run = kind
    this.state.runTime = 0
    this.runStarted = false
    this.runWaiting = 0
    this.runPeak = 0
    const improved = this.save.career?.improved
    this.runCareerEligible = kind === '0-100' && this.careerStageIsActive('speed-trial') && Boolean(improved)
      && Boolean(this.save.career?.baseline && improved && improved.hp >= careerTarget(this.save.career.baseline))
      && improved?.engineId === this.engine.id && careerConfiguration(improved.build) === careerConfiguration(this.build)
      && this.safeCareerTune(this.build, this.engine) && this.build.health >= 95
    this.runCareerSafe = this.runCareerEligible
    this.runCareerEngineId = this.engine.id
    this.runCareerBuild = copy(this.build)
    return this.emit(true, 'Испытание готово. Удерживайте газ для старта.', 'Run ready. Hold the gas to launch.')
  }

  cancelRun(): void {
    if (!this.state.run && !this.state.dyno) return
    const dyno = this.state.dyno
    if (dyno) this.state.cooldown = 20
    this.state.dyno = false
    this.state.dynoProgress = 0
    this.state.run = null
    this.state.runTime = 0
    this.state.speed = 0
    this.state.gear = 0
    this.state.shifting = 0
    this.releaseInputs()
    this.runCareerEligible = false
    this.runCareerSafe = false
    this.runCareerBuild = null
    this.dynoCareerStage = null
    this.dynoCareerBuild = null
    this.emit(true, 'Испытание отменено.', 'Run cancelled.', dyno)
  }

  private validConfig(raw: unknown, engine: EngineSpec): raw is Record<string, unknown> {
    if (!record(raw) || !record(raw.parts) || !record(raw.tune)) return false
    for (const category of CATEGORIES) if (!partById(category.id, raw.parts[category.id])) return false
    for (const key of Object.keys(raw.parts)) if (!partById(key, raw.parts[key])) return false
    const normalized = this.normalizedBuild(raw, engine)
    for (const key of ['boost', 'fuel', 'timing', 'limiter', 'idle', 'finalDrive'] as const) if (!finite(raw.tune[key])) return false
    for (const key of ['ratios', 'mapBoost', 'mapTiming'] as const) {
      const values = raw.tune[key]
      if (!Array.isArray(values) || values.length !== normalized.tune[key].length || values.some(value => !finite(value))) return false
    }
    if (raw.finishes !== undefined) {
      if (!record(raw.finishes)) return false
      const finishes = raw.finishes
      if (Object.keys(normalized.finishes).some(target => !FINISHES.some(finish => finish.id === finishes[target])) || Object.entries(finishes).some(([target, id]) => !Object.hasOwn(normalized.finishes, target) || !FINISHES.some(finish => finish.id === id))) return false
    }
    return true
  }

  saveBuild(name: string): ActionResult {
    if (this.save.garage.length >= 24) return this.emit(false, 'В гараже заняты все 24 места.', 'All 24 garage slots are occupied.')
    if (typeof name !== 'string') return this.emit(false, 'Введите название сборки.', 'Enter a build name.')
    const title = name.trim().length ? name.slice(0, 64) : this.engine.name
    const saved = { id: this.newId(), name: title, engineId: this.engine.id, build: copy(this.build), hp: this.performance.hp, created: Date.now() }
    this.save.garage.push(saved)
    const career = this.save.career
    if (career && this.careerStageIsActive('save-build') && this.canModify() && this.build.health >= 95 && career.trial && career.improved
      && career.trial.engineId === this.engine.id && career.improved.engineId === this.engine.id
      && careerConfiguration(career.trial.build) === careerConfiguration(this.build)
      && careerConfiguration(career.improved.build) === careerConfiguration(this.build)) career.savedBuildId = saved.id
    return this.emit(true, 'Сборка сохранена в гараже.', 'Build saved to the garage.', true)
  }

  private newId(): string {
    let id: string
    do { id = `build-${Date.now().toString(36)}-${(++this.sequence).toString(36)}` } while (this.save.garage.some(build => build.id === id))
    return id
  }

  loadBuild(id: string): ActionResult {
    if (!this.canModify()) return this.modificationError()
    const saved = this.save.garage.find(build => build.id === id)
    const engine = saved && engineById(saved.engineId)
    if (!saved || !engine || !this.validConfig(saved.build, engine)) return this.emit(false, 'Сборка повреждена или не найдена.', 'Build is invalid or missing.')
    const build = this.normalizedBuild(saved.build, engine)
    let cost = this.save.owned.includes(engine.id) ? 0 : engine.price
    const missing: string[] = []
    for (const category of CATEGORIES) {
      const part = partById(category.id, build.parts[category.id])!
      const key = partKey(category.id, part.id)
      if (!this.inventory(engine.id).includes(key) && part.id !== category.parts[0].id && !missing.includes(key)) { cost += part.price; missing.push(key) }
    }
    const finishes = [...new Set(Object.values(build.finishes).filter(finish => !this.save.finishes.includes(finish)))]
    for (const id of finishes) cost += FINISHES.find(finish => finish.id === id)!.price
    if (!this.pay(cost)) return this.emit(false, `Для загрузки нужно $${cost}.`, `Loading this build costs $${cost}.`)
    const previous = this.save.builds[engine.id]
    build.health = previous?.health ?? 100
    build.nos = previous?.nos ?? 100
    if (!this.save.owned.includes(engine.id)) this.save.owned.push(engine.id)
    this.save.inventory[engine.id] = [...new Set([...stockInventory(), ...this.inventory(engine.id), ...missing])]
    this.syncInventoryView(engine.id)
    this.save.finishes.push(...finishes)
    this.save.builds[engine.id] = copy(build)
    this.selectEngine(engine.id)
    return this.emit(true, cost ? `Сборка загружена. Покупки: $${cost}.` : 'Сборка загружена.', cost ? `Build loaded. Purchases: $${cost}.` : 'Build loaded.', true)
  }

  deleteBuild(id: string): ActionResult {
    const index = this.save.garage.findIndex(build => build.id === id)
    if (index < 0) return this.emit(false, 'Сборка не найдена.', 'Build not found.')
    this.save.garage.splice(index, 1)
    return this.emit(true, 'Сборка удалена из гаража.', 'Build removed from the garage.', true)
  }

  importBuild(text: string): ActionResult {
    if (this.save.garage.length >= 24) return this.emit(false, 'В гараже заняты все 24 места.', 'All 24 garage slots are occupied.')
    try {
      if (typeof text !== 'string' || text.length > 100000) throw new Error('Invalid input')
      const data: unknown = JSON.parse(text)
      if (!record(data) || data.format !== 'engine-lab-build' || data.version !== 1 || typeof data.name !== 'string') throw new Error('Invalid format')
      const engine = engineById(data.engineId)
      if (!engine || !this.validConfig(data.build, engine)) throw new Error('Invalid build')
      const build = this.normalizedBuild(data.build, engine)
      this.save.garage.push({ id: this.newId(), name: data.name.slice(0, 64), engineId: engine.id, build, hp: estimate(engine, build).hp, created: Date.now() })
      return this.emit(true, 'Сборка импортирована в гараж.', 'Build imported into the garage.', true)
    } catch {
      return this.emit(false, 'Некорректный JSON сборки Engine Lab v1.', 'Invalid Engine Lab v1 build JSON.')
    }
  }

  exportBuild(id: string): string {
    const saved = this.save.garage.find(build => build.id === id)
    if (!saved) { this.emit(false, 'Сборка не найдена.', 'Build not found.'); return '' }
    const { health: _health, nos: _nos, ...config } = saved.build
    this.emit(true, 'Конфигурация готова к экспорту.', 'Build configuration is ready to export.')
    return JSON.stringify({ format: 'engine-lab-build', version: 1, name: saved.name, engineId: saved.engineId, build: config }, null, 2)
  }

  claimAchievement(id: string): ActionResult {
    const achievement = ACHIEVEMENTS.find(item => item.id === id)
    if (!achievement) return this.emit(false, 'Достижение не найдено.', 'Achievement not found.')
    if (this.save.claimed.includes(id)) return this.emit(false, 'Награда уже получена.', 'Reward already claimed.')
    const progress = achievement.progress(this.save)
    if (!finite(progress) || progress < 1) return this.emit(false, 'Условия достижения ещё не выполнены.', 'Achievement requirements are not met yet.')
    if (!finite(this.save.cash) || this.save.cash < 0 || this.save.cash > CASH_LIMIT) return this.emit(false, 'Некорректный баланс.', 'The cash balance is invalid.')
    this.save.claimed.push(id)
    this.earn(achievement.reward)
    return this.emit(true, `Награда: +$${achievement.reward}.`, `Reward: +$${achievement.reward}.`, true)
  }

  claimCareerStage(id: string): ActionResult {
    const stage = CAREER_STAGES.find(item => item.id === id)
    if (!stage) return this.emit(false, 'Этап карьеры не найден.', 'Career stage not found.')
    const career = this.save.career ??= freshCareer()
    if (career.claimed.includes(id)) return this.emit(false, 'Награда за этап уже получена.', 'Career stage reward already claimed.')
    const next = CAREER_STAGES[career.claimed.length]
    if (!next || next.id !== id) return this.emit(false, 'Сначала завершите предыдущий этап.', 'Claim the previous stage first.')
    const current = this.career.current
    if (!current || current.id !== id || current.progress < 1) return this.emit(false, 'Условия этапа ещё не выполнены.', 'Career stage requirements are not met yet.')
    if (!finite(this.save.cash) || this.save.cash < 0 || this.save.cash > CASH_LIMIT) return this.emit(false, 'Некорректный баланс.', 'The cash balance is invalid.')
    career.claimed.push(id)
    this.earn(stage.reward)
    return this.emit(true, `Этап завершён: +$${stage.reward}.`, `Stage complete: +$${stage.reward}.`, true)
  }

  persist(): void {
    try {
      this.save.dynoCooldown = clamp(this.state.cooldown, 0, 20)
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.save))
      if (this.storage) this.storageError = false
      this.saveTime = 0
    } catch {
      this.storageError = true
      this.notice = ['Не удалось сохранить прогресс. Проверьте доступ к хранилищу.', 'Could not save progress. Check browser storage access.']
    }
  }

  private roadRpm(speed: number, gear = this.state.gear): number {
    if (gear < 1) return 0
    const circumference = this.engine.bike ? 1.94 : 1.99
    return speed * 1000 / 60 / circumference * this.build.tune.finalDrive * (this.build.tune.ratios[gear - 1] ?? 1)
  }

  private roadSpeed(rpm: number, gear = this.state.gear): number {
    if (gear < 1) return 0
    return rpm * (this.engine.bike ? 1.94 : 1.99) * 60 / 1000 / this.build.tune.finalDrive / (this.build.tune.ratios[gear - 1] ?? 1)
  }

  private map(values: number[], rpm: number): number {
    if (!['standalone', 'motorsport'].includes(this.build.parts.ecu)) return values === this.build.tune.mapBoost ? 100 : 0
    const fraction = rpm / Math.max(1, this.build.tune.limiter)
    return values[fraction < 0.45 ? 0 : fraction < 0.75 ? 1 : 2]
  }

  private output(rpm: number, boost: number, throttle: number, nos: boolean, performance: Performance): { hp: number; torque: number } {
    const fraction = clamp(rpm / Math.max(1, this.engine.redline), 0, 1.5)
    const torqueShape = 0.3 + 0.7 * Math.exp(-Math.pow((fraction - (this.engine.fuel === 'diesel' ? 0.57 : 0.7)) / 0.43, 2))
    const peakFraction = this.engine.fuel === 'diesel' ? 0.78 : 0.91
    const normalization = peakFraction * (0.3 + 0.7 * Math.exp(-Math.pow((peakFraction - (this.engine.fuel === 'diesel' ? 0.57 : 0.7)) / 0.43, 2)))
    const targetBoost = Math.min(performance.boostCap, this.build.tune.boost * this.map(this.build.tune.mapBoost, this.build.tune.limiter) / 100)
    const boostFactor = (1 + boost * 0.85) / (1 + targetBoost * 0.85)
    const localTiming = this.map(this.build.tune.mapTiming, rpm)
    const highTiming = this.map(this.build.tune.mapTiming, this.build.tune.limiter)
    const timing = clamp((1 + (this.build.tune.timing + localTiming) * 0.011) / (1 + (this.build.tune.timing + highTiming) * 0.011), 0.7, 1.3)
    const combustion = throttle > 0.02 ? throttle : 0.018
    let hp = performance.hp * fraction * torqueShape / normalization * boostFactor * timing * combustion
    if (nos) hp += this.engine.hp * this.save.nosShot / 100
    if (rpm > this.build.tune.limiter) hp *= 0.08
    hp = clamp(hp, 0, 100000)
    return { hp, torque: rpm > 1 ? hp * 7127 / rpm : 0 }
  }

  step(dt: number): void {
    if (!finite(dt) || dt <= 0 || this.state.paused) return
    // Discard suspended-tab time; substeps keep braking and shift timing stable.
    let remaining = Math.min(dt, 0.1)
    while (remaining > 1e-8) {
      const slice = Math.min(remaining, 1 / 120)
      this.advance(slice)
      remaining -= slice
    }
    if (this.saveTime >= 5) this.persist()
  }

  private advance(dt: number): void {
    const state = this.state
    const build = this.build
    const performance = this.performance
    this.clock += dt
    this.saveTime += dt
    this.save.stats.seconds += dt
    state.cooldown = Math.max(0, state.cooldown - dt)
    this.save.dynoCooldown = state.cooldown
    state.flame = Math.max(0, state.flame - dt * 3.5)
    state.purge = Math.max(0, state.purge - dt * 1.8)
    state.shifting = Math.max(0, state.shifting - dt)
    if (this.input.gas && state.autoRev) state.autoRev = false
    const autoThrottle = state.autoRev ? 0.48 + Math.sin(this.clock * 1.8) * 0.35 : 0
    const desiredThrottle = state.dyno ? (this.dynoTime < 6.35 ? 1 : 0) : this.input.gas ? 1 : autoThrottle
    state.throttle = approach(state.throttle, state.mode === 'running' ? desiredThrottle : 0, 13, dt)
    state.brake = state.dyno ? 0 : this.input.brake ? 1 : 0
    state.knock = false
    state.nosActive = false
    if (state.mode === 'cranking') {
      this.crankTime += dt
      state.rpm = approach(state.rpm, 260 + Math.sin(this.clock * 35) * 25, 18, dt)
      if (this.crankTime >= 1) {
        state.mode = 'running'
        state.rpm = Math.max(400, state.rpm)
        this.save.stats.starts++
        if (this.save.career) {
          this.save.career.started = true
          this.persist()
        }
        this.emit(true, 'Двигатель работает.', 'Engine running.')
      }
    }
    if (state.mode === 'running') this.running(dt, performance)
    else {
      state.hp = 0; state.torque = 0; state.afr = 0; state.oilPressure = 0
      state.boost = approach(state.boost, 0, 3, dt)
      if (state.mode !== 'cranking') state.rpm = Math.max(0, state.rpm - dt * (800 + state.rpm * 0.55))
      this.coast(dt)
    }
    state.phase = (state.phase + state.rpm / 60 * Math.PI * 2 * dt) % (Math.PI * 4)
    const load = state.mode === 'running' ? state.throttle : 0
    const cooling = clamp(performance.cooling, 0.3, 8)
    const coolantTarget = load > 0 ? 74 + load * (28 + state.boost * 9 + (state.nosActive ? 8 : 0)) / Math.sqrt(cooling) : state.mode === 'running' ? 76 : 24
    const oilTarget = state.mode === 'running' ? 76 + load * (38 + state.boost * 12 + (state.nosActive ? 10 : 0)) / Math.pow(cooling, 0.3) : 24
    const timing = build.tune.timing + this.map(build.tune.mapTiming, state.rpm)
    const leanHeat = this.engine.fuel === 'diesel' ? Math.max(0, 18 - build.tune.fuel) : Math.max(0, build.tune.fuel - 12.8)
    const egtTarget = state.mode === 'running' ? 300 + load * (500 + state.boost * 100 + leanHeat * 70 + Math.max(0, timing - 2) * 12 + (state.nosActive ? 85 : 0)) : 24
    state.coolant = approach(state.coolant, coolantTarget, load > 0.2 ? 0.095 : 0.045, dt)
    state.oil = approach(state.oil, oilTarget, load > 0.2 ? 0.045 : 0.025, dt)
    state.egt = approach(state.egt, egtTarget, load > 0.2 ? 0.8 : 0.42, dt)
    if (state.mode === 'running') this.damage(dt, performance)
    if (state.dyno && (state.knock || build.health < 95)) this.dynoCareerSafe = false
    if (state.run && (state.nosActive || state.knock || build.health < 95)) this.runCareerSafe = false
    const career = this.save.career
    if (career && this.careerStageIsActive('first-start') && career.started) {
      if (state.mode === 'running' && state.throttle >= 0.75 && state.speed >= 10 && career.throttleSeconds < 2) {
        const previous = career.throttleSeconds
        career.throttleSeconds = Math.min(2, career.throttleSeconds + dt)
        if (Math.floor(previous) < Math.floor(career.throttleSeconds) || career.throttleSeconds >= 2) this.persist()
      }
      if (!career.braked && state.mode === 'running' && this.input.brake && state.brake >= 0.5 && state.speed >= 5) {
        career.braked = true
        this.persist()
      }
    }
    if (!state.dyno) this.save.stats.distance += state.speed / 3.6 * dt
    this.save.stats.maxHp = Math.max(this.save.stats.maxHp, state.hp)
    if (!state.dyno) this.save.stats.maxSpeed = Math.max(this.save.stats.maxSpeed, state.speed)
    this.save.stats.maxBoost = Math.max(this.save.stats.maxBoost, state.boost)
    const revIncome = state.mode === 'running' ? (1.5 + Math.sqrt(Math.max(0, state.hp)) * 0.65 * state.throttle) * (state.autoRev ? 0.3 : 1) : 0
    this.earn(dt * ((120 + this.save.shopLevel * 90) / 60 + revIncome))
    for (const [seconds, amount] of GIFTS) {
      if (this.save.stats.seconds + 1e-6 >= seconds && !this.save.gifts.includes(seconds)) {
        this.save.gifts.push(seconds)
        this.earn(amount)
        this.emit(true, `Подарок за ${seconds / 60} мин: +$${amount}.`, `${seconds / 60} minute gift: +$${amount}.`, true)
      }
    }
    if (state.run) this.updateRun(dt)
    this.previousThrottle = state.throttle
  }

  private running(dt: number, performance: Performance): void {
    const state = this.state
    const tune = this.build.tune
    const launch = state.launch && this.input.gas && this.input.brake && state.speed < 2 && !state.dyno
    if (state.dyno) {
      this.dynoTime += dt
      state.dynoProgress = clamp(this.dynoTime / 8, 0, 1)
      const t = clamp(this.dynoTime / 6.35, 0, 1)
      const from = Math.max(tune.idle, tune.limiter * 0.25)
      state.rpm = this.dynoTime <= 6.35 ? from + (tune.limiter - from) * Math.pow(t, 1.45) : approach(state.rpm, tune.idle, 0.13, dt)
      state.speed = this.roadSpeed(state.rpm)
    } else {
      if (state.automatic && state.shifting <= 0 && !state.autoRev) {
        if (state.gear === 0 && this.input.gas) this.changeGear(1)
        else if (state.gear > 0 && this.roadRpm(state.speed) >= tune.limiter * 0.94 && state.rpm >= tune.limiter * 0.94 && state.throttle > 0.5 && state.gear < performance.gears && !launch) this.changeGear(state.gear + 1)
        else if (state.gear > 1 && this.roadRpm(state.speed) < tune.limiter * 0.32 && this.roadRpm(state.speed, state.gear - 1) < tune.limiter * 0.8) this.changeGear(state.gear - 1)
      }
      const idle = tune.idle + Math.sin(this.clock * 8.5) * 24
      const freeRpm = idle + state.throttle * (tune.limiter - idle)
      const roadRpm = this.roadRpm(state.speed)
      const coupled = state.gear > 0 && !launch && !state.autoRev
      const launchRpm = Math.max(tune.idle, Math.min(3000, tune.limiter * 0.32))
      const clutchSlip = state.throttle * Math.max(0, launchRpm - roadRpm * 0.5)
      const target = launch ? Math.min(tune.limiter * 0.62, 6000) : coupled ? Math.max(idle, roadRpm + clutchSlip) : freeRpm
      const flywheel = CATEGORIES.find(category => category.id === 'flywheel')
      const flywheelIndex = Math.max(0, flywheel?.parts.findIndex(part => part.id === this.build.parts.flywheel) ?? 0)
      state.rpm = approach(state.rpm, target, (coupled ? 16 : 2.9) * (1 + flywheelIndex * 0.2), dt)
      state.rpm = clamp(state.rpm, 0, tune.limiter * 1.12)
      if (launch && state.rpm > tune.limiter * 0.56) state.flame = Math.max(state.flame, 0.25 + 0.3 * Math.sin(this.clock * 30))
    }
    const spool = clamp((state.rpm / tune.limiter - 0.22) / 0.52, 0, 1)
    const targetBoost = Math.min(performance.boostCap, tune.boost * this.map(tune.mapBoost, state.rpm) / 100) * spool * state.throttle
    const lag = performance.induction === 'compound' ? 0.85 : performance.induction === 'twin' ? 1.55 : 1.15
    state.boost = approach(state.boost, performance.induction === 'na' ? 0 : targetBoost, targetBoost > state.boost ? lag : 2.8, dt)
    const hasNos = this.input.nos && this.input.gas && state.throttle > 0.9 && state.rpm >= 2500 && state.shifting <= 0 && !state.dyno && this.build.nos > 1e-8
    const duration = this.save.nosShot === 90 ? 6 : this.save.nosShot === 50 ? 9 : 14
    const nosDt = hasNos ? Math.min(dt, this.build.nos * duration / 100) : 0
    state.nosActive = nosDt > 0
    if (state.nosActive) {
      this.build.nos = Math.max(0, this.build.nos - nosDt / duration * 100)
      this.save.stats.nosSeconds += nosDt
    }
    const output = this.output(state.rpm, state.boost, state.throttle, state.nosActive, performance)
    state.hp = state.shifting > 0 ? 0 : output.hp
    state.torque = state.shifting > 0 ? 0 : output.torque
    state.afr = state.throttle > 0.25 ? tune.fuel : state.rpm > tune.idle * 2 && state.gear > 0 ? 18.5 : 14.7
    state.oilPressure = clamp(1.1 + state.rpm / tune.limiter * 4.6 - Math.max(0, state.oil - 125) * 0.025, 0.2, 7)
    if (this.previousThrottle > 0.5 && state.throttle < 0.5 && state.rpm > 3500) state.flame = 1
    if (!state.dyno) this.drive(dt, launch)
    else {
      if (this.dynoTime <= 6.35) {
        this.dynoSample += dt
        if (this.dynoSample >= 0.08 || !state.dynoPoints.length) {
          this.dynoSample = 0
          state.dynoPoints.push({ rpm: state.rpm, hp: state.hp, torque: state.torque, boost: state.boost })
        }
      }
      if (this.dynoTime >= 8 - 1e-7) this.finishDyno()
    }
  }

  private coast(dt: number): void {
    const ms = this.state.speed / 3.6
    this.state.speed = Math.max(0, ms - (0.17 + ms * ms * 0.00036 + this.state.brake * 10.5) * dt) * 3.6
  }

  private drive(dt: number, launch: boolean): void {
    const state = this.state
    const ms = state.speed / 3.6
    const mass = this.engine.bike ? 270 : 1180 + this.engine.cylinders * 24 + this.engine.rotors * 35
    const wheelRadius = (this.engine.bike ? 1.94 : 1.99) / (Math.PI * 2)
    const ratio = (this.build.tune.ratios[state.gear - 1] ?? 0) * this.build.tune.finalDrive
    const clutchPart = CATEGORIES.find(category => category.id === 'clutch')
    const clutchIndex = Math.max(0, clutchPart?.parts.findIndex(part => part.id === this.build.parts.clutch) ?? 0)
    const clutchCapacity = this.engine.hp * (this.engine.bike ? 1.8 : 2.1) * (1 + clutchIndex * 0.4)
    const transmittedTorque = Math.min(state.torque, Math.max(clutchCapacity, this.engine.hp))
    const wheelForce = state.gear > 0 && !launch && state.shifting <= 0 ? transmittedTorque * ratio * 0.86 / wheelRadius : 0
    const powerForce = state.hp * 745.7 * 0.86 / Math.max(7, ms)
    const traction = this.engine.bike ? 8.2 : 7.8
    const force = Math.min(wheelForce, powerForce, mass * traction)
    const drag = (this.engine.bike ? 0.2 : 0.36) * ms * ms
    const rolling = state.speed > 0.02 ? mass * 0.13 : 0
    const engineBraking = state.throttle < 0.1 && state.gear > 0 ? mass * 0.3 : 0
    const acceleration = (force - drag - rolling - engineBraking) / mass - state.brake * 10.5
    const gearLimit = this.roadSpeed(this.build.tune.limiter)
    state.speed = clamp((ms + acceleration * dt) * 3.6, 0, state.gear ? Math.min(900, gearLimit * 1.01) : 900)
    if (state.speed < 0.05) state.speed = 0
  }

  private damage(dt: number, performance: Performance): void {
    const state = this.state
    const tune = this.build.tune
    const timing = tune.timing + this.map(tune.mapTiming, state.rpm)
    const boostRisk = Math.max(0, state.boost - performance.safeBoost - 0.02)
    const timingRisk = Math.max(0, timing - 2)
    const leanRisk = this.engine.fuel === 'diesel' ? Math.max(0, 16 - tune.fuel) : Math.max(0, tune.fuel - 13.6)
    const fuelPart = CATEGORIES.find(category => category.id === 'fuel-system' || category.id === 'fuelSystem' || category.id === 'fuel')
    const fuelIndex = Math.max(0, fuelPart?.parts.findIndex(part => part.id === this.build.parts[fuelPart.id]) ?? 0)
    const nosRisk = state.nosActive ? Math.max(0, this.save.nosShot / 100 - (0.3 + fuelIndex * 0.25)) : 0
    const load = state.throttle * clamp(state.rpm / tune.limiter, 0, 1)
    state.knock = load > 0.35 && boostRisk + timingRisk * 0.12 + leanRisk * 0.3 + nosRisk > 0.12
    const heat = Math.max(0, state.coolant - 117) * 0.035 + Math.max(0, state.oil - 143) * 0.02
    const overRev = Math.max(0, state.rpm - performance.redline) / 1000
    const damage = (load * (boostRisk * 2.8 + timingRisk * 0.13 + leanRisk * 0.22 + nosRisk * 0.65 + overRev * 1.2) + heat) * 0.08
    this.build.health = Math.max(0, this.build.health - damage * dt)
    if (this.build.health <= 0) {
      const wasDyno = state.dyno
      state.mode = 'broken'
      state.autoRev = false
      state.hp = 0; state.torque = 0
      state.run = null; state.dyno = false
      if (wasDyno) state.cooldown = 20
      this.releaseInputs()
      this.emit(false, 'Двигатель сломан. Остановитесь и выполните ремонт.', 'Engine broken. Stop and repair it.', true)
    }
  }

  private finishDyno(): void {
    const points = copy(this.state.dynoPoints)
    if (points.length < 2) { this.cancelRun(); return }
    const hp = points.reduce((best, point) => point.hp > best.hp ? point : best)
    const torque = points.reduce((best, point) => point.torque > best.torque ? point : best)
    const reward = Math.round(150 + Math.sqrt(hp.hp) * 10)
    const result: DynoResult = { hp: hp.hp, hpRpm: hp.rpm, torque: torque.torque, torqueRpm: torque.rpm, boost: Math.max(...points.map(point => point.boost)), reward, points, engineId: this.engine.id, date: Date.now() }
    const career = this.save.career
    const careerEngine = engineById(this.dynoCareerEngineId)
    const testBuild = this.dynoCareerBuild
    const testPerformance = careerEngine && testBuild ? estimate(careerEngine, testBuild) : null
    const dynoSafe = this.dynoCareerSafe && !this.state.knock && this.build.health >= 95 && testPerformance !== null
      && (testPerformance.induction === 'na' || result.boost <= testPerformance.safeBoost + 0.02)
    if (career && careerEngine && testBuild && testPerformance && dynoSafe && this.dynoCareerEngineId === this.engine.id) {
      if (this.dynoCareerStage === 'baseline-dyno' && this.careerStageIsActive('baseline-dyno') && !career.baseline
        && careerConfiguration(testBuild) === careerConfiguration(defaultBuild(careerEngine)) && result.hp <= careerEngine.hp * 1.05) {
        career.baseline = { engineId: careerEngine.id, build: copy(testBuild), hp: result.hp }
      } else if (this.dynoCareerStage === 'power-gain' && this.careerStageIsActive('power-gain') && career.baseline
        && career.baseline.engineId === careerEngine.id && career.upgradeGain >= CAREER_UPGRADE && career.tuned
        && this.careerUpgradeGain(testBuild, careerEngine.id) >= CAREER_UPGRADE) {
        const tuneChanged = JSON.stringify(testBuild.tune) !== JSON.stringify(career.baseline.build.tune)
        if (tuneChanged && this.safeCareerTune(testBuild, careerEngine) && (!career.improved || result.hp > career.improved.hp)) {
          career.improved = { engineId: careerEngine.id, build: copy(testBuild), hp: result.hp }
        }
      }
    }
    this.save.lastDyno = result
    this.save.bestDyno[this.engine.id] = Math.max(this.save.bestDyno[this.engine.id] ?? 0, result.hp)
    this.save.stats.dynos++
    this.save.stats.maxHp = Math.max(this.save.stats.maxHp, result.hp)
    this.state.dyno = false
    this.state.dynoProgress = 1
    this.state.cooldown = 20
    this.state.speed = 0
    this.state.gear = 0
    this.state.throttle = 0
    this.earn(reward)
    this.releaseInputs()
    this.dynoCareerStage = null
    this.dynoCareerBuild = null
    this.emit(true, `Замер: ${Math.round(result.hp)} л.с. Награда +$${reward}.`, `Dyno: ${Math.round(result.hp)} hp. Reward +$${reward}.`, true)
  }

  private updateRun(dt: number): void {
    const state = this.state
    const kind = state.run
    if (!kind) return
    if (!this.runStarted) {
      this.runWaiting += dt
      // Launch preparation and the starter do not count toward acceleration time.
      if (state.mode === 'running' && this.input.gas && !this.input.brake && state.speed > 0.02) this.runStarted = true
      else {
        if (this.runWaiting >= 120) { this.cancelRun(); this.emit(false, 'Испытание отменено: старт не выполнен.', 'Run cancelled: no launch was made.') }
        return
      }
    }
    state.runTime += dt
    this.runPeak = Math.max(this.runPeak, state.speed)
    const goal = kind === '0-100' ? 100 : 200
    if (kind !== 'top-speed' && state.speed >= goal) {
      this.finishRun(kind, state.runTime)
    } else if (kind === 'top-speed' && state.runTime >= 30) {
      this.finishRun(kind, this.runPeak)
    } else if (state.runTime >= 120) {
      this.cancelRun()
      this.emit(false, 'Лимит времени: скорость не достигнута.', 'Time limit: target speed was not reached.')
    }
  }

  private finishRun(kind: RunKind, value: number): void {
    if (!finite(value) || value <= 0) { this.cancelRun(); return }
    const previous = this.save.records[kind]
    const better = previous === undefined || (kind === 'top-speed' ? value > previous : value < previous)
    if (better) this.save.records[kind] = value
    const reward = kind === 'top-speed' ? Math.round(300 + value * 1.5) : Math.round(250 + (kind === '0-100' ? 1200 : 2400) / Math.max(2, value))
    this.save.lastRun = { kind, value, reward, date: Date.now() }
    this.save.stats.runs++
    const career = this.save.career
    if (kind === '0-100' && value <= CAREER_RUN_LIMIT && career && career.improved && this.runCareerEligible && this.runCareerSafe
      && this.careerStageIsActive('speed-trial') && this.runCareerBuild && this.runCareerEngineId === career.improved.engineId
      && careerConfiguration(this.runCareerBuild) === careerConfiguration(career.improved.build)) {
      career.trial = { engineId: this.runCareerEngineId, build: copy(this.runCareerBuild), kind: '0-100', value }
    }
    this.state.run = null
    this.earn(reward)
    this.releaseInputs()
    this.runCareerEligible = false
    this.runCareerSafe = false
    this.runCareerBuild = null
    const display = kind === 'top-speed' ? `${value.toFixed(1)} km/h` : `${value.toFixed(2)} s`
    this.emit(true, `Результат: ${display}. Награда +$${reward}.`, `Result: ${display}. Reward +$${reward}.`, true)
  }
}
