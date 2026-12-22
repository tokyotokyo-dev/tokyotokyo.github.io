import { useId, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { ACHIEVEMENTS, CATEGORIES, ENGINES, FINISHES, FINISH_TARGETS, defaultTune, estimate, getPart } from './data'
import type { ActionResult, Build, DynoPoint, EngineSpec, Language, Pair, RunKind, Simulator, Tune } from './types'
import './panels.css'

export type Panel = 'engines' | 'build' | 'tuning' | 'dyno' | 'career' | 'garage' | 'shop'

type PanelProps = { panel: Panel; sim: Simulator; lang: Language; onChange: () => void; onClose: () => void }
type Choice<T extends string> = { id: T; label: Pair }
type Translate = (ru: string, en: string) => string
const titles: Record<Panel, Pair> = {
  engines: ['Двигатели', 'Engines'], build: ['Сборка', 'Build'], tuning: ['Настройка', 'Tuning'],
  dyno: ['Испытания', 'Testing'], career: ['Карьера', 'Career'], garage: ['Гараж', 'Garage'], shop: ['Мастерская', 'Workshop'],
}
const buildTabs: Choice<'parts' | 'style' | 'nitrous' | 'sell'>[] = [
  { id: 'parts', label: ['Детали', 'Parts'] }, { id: 'style', label: ['Внешний вид', 'Style'] },
  { id: 'nitrous', label: ['Закись азота', 'Nitrous'] }, { id: 'sell', label: ['Продать', 'Sell'] },
]
const tuneTabs: Choice<'base' | 'ecu' | 'gearbox'>[] = [
  { id: 'base', label: ['Основные', 'Base tune'] }, { id: 'ecu', label: ['Карта ЭБУ', 'ECU map'] }, { id: 'gearbox', label: ['Коробка передач', 'Gearbox'] },
]
const engineFilters: Choice<'all' | 'petrol' | 'diesel' | 'bikes'>[] = [
  { id: 'all', label: ['Все', 'All'] }, { id: 'petrol', label: ['Бензин', 'Petrol'] },
  { id: 'diesel', label: ['Дизель', 'Diesel'] }, { id: 'bikes', label: ['Мото', 'Bikes'] },
]
const runs: { kind: RunKind; label: Pair; description: Pair }[] = [
  { kind: '0-100', label: ['0–100 км/ч', '0–100 km/h'], description: ['Разгон с места до 100 км/ч.', 'Accelerate from rest to 100 km/h.'] },
  { kind: '0-200', label: ['0–200 км/ч', '0–200 km/h'], description: ['Разгон с места до 200 км/ч.', 'Accelerate from rest to 200 km/h.'] },
  { kind: 'top-speed', label: ['Максимальная скорость', 'Top speed'], description: ['Замер предельной скорости сборки.', 'Measure the build’s maximum speed.'] },
]

function Tabs<T extends string>({ items, value, onSelect, lang, label }: {
  items: Choice<T>[]; value: T; onSelect: (id: T) => void; lang: Language; label: string
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const moveFocus = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : direction ? (index + direction + items.length) % items.length : -1
    if (target < 0) return
    event.preventDefault()
    onSelect(items[target].id)
    buttons.current[target]?.focus()
  }
  return <nav className="ew-tabs" aria-label={label}>{items.map((item, index) => <button key={item.id} ref={element => { buttons.current[index] = element }} type="button"
    aria-pressed={value === item.id} onKeyDown={event => moveFocus(event, index)} onClick={() => onSelect(item.id)}>{item.label[lang === 'ru' ? 0 : 1]}</button>)}</nav>
}

function Slider({ label, value, min, max, step = 1, display, hint, warning, disabled, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; display: string; hint?: string
  warning?: boolean; disabled?: boolean; onChange: (value: number) => void
}) {
  const id = useId()
  return <div className={`ew-slider${warning ? ' ew-warning' : ''}`}>
    <div className="ew-slider-title"><label htmlFor={id}>{label}</label><output htmlFor={id}>{display}</output></div>
    <input id={id} type="range" min={min} max={Math.max(min, max)} step={step}
      value={Math.min(max, Math.max(min, value))} disabled={disabled} aria-valuetext={display}
      aria-describedby={hint ? `${id}-hint` : undefined} onChange={event => onChange(Number(event.target.value))} />
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>
}

function EngineMark({ engine }: { engine: EngineSpec }) {
  const count = Math.max(1, Math.min(16, engine.rotors || engine.cylinders))
  const columns = engine.banks > 1 ? Math.ceil(count / engine.banks) : count
  return <svg className="ew-engine-mark" viewBox="0 0 64 42" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M4 35h56M8 31V7h48v24M14 3h36" />
    {Array.from({ length: count }, (_, i) => {
      const x = 12 + (i % columns) * (40 / columns)
      const y = 9 + Math.floor(i / columns) * (engine.banks > 2 ? 5.5 : 11)
      return engine.rotors ? <path key={i} d={`M${x} ${y + 7}l4 -7 4 7Z`} />
        : <rect key={i} x={x} y={y} width={Math.min(7, 34 / columns)} height={engine.banks > 2 ? 4 : 7} rx="1" />
    })}
    <path d="M20 31v4m24-4v4" />
  </svg>
}

function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function GearChart({ build, gears, engine, lang }: { build: Build; gears: number; engine: EngineSpec; lang: Language }) {
  const t: Translate = (ru, en) => lang === 'ru' ? ru : en
  const ratios = build.tune.ratios.slice(0, gears)
  const limiter = build.tune.limiter
  const wheelFactor = (engine.bike ? 1.94 : 1.99) * 60 / 1000
  const maxSpeed = Math.max(100, Math.ceil(Math.max(...ratios.map(ratio => limiter * wheelFactor / (ratio * build.tune.finalDrive))) / 50) * 50)
  const x = (speed: number) => 44 + speed / maxSpeed * 490
  const y = (rpm: number) => 222 - rpm / (limiter * 1.12) * 190
  return <figure className="ew-chart">
    <figcaption>{t('Обороты и скорость по передачам', 'RPM and speed by gear')}</figcaption>
    <svg viewBox="0 0 580 264" role="img" aria-label={t('График передач по текущим передаточным числам', 'Gear chart using the current gear ratios')}>
      {[0, 0.25, 0.5, 0.75, 1].map(fraction => <g key={fraction} className="ew-chart-grid">
        <path d={`M44 ${y(limiter * fraction)}H534M${x(maxSpeed * fraction)} 32V222`} />
        <text x="37" y={y(limiter * fraction) + 4} textAnchor="end">{Math.round(limiter * fraction / 100) / 10}k</text>
        <text x={x(maxSpeed * fraction)} y="240" textAnchor="middle">{Math.round(maxSpeed * fraction)}</text>
      </g>)}
      <path className="ew-limit-line" d={`M44 ${y(limiter)}H534`} />
      {ratios.map((ratio, index) => {
        const end = limiter * wheelFactor / (ratio * build.tune.finalDrive)
        const start = index ? limiter * wheelFactor / (ratios[index - 1] * build.tune.finalDrive) : 0
        const startRpm = start * ratio * build.tune.finalDrive / wheelFactor
        return <g key={index} className={index % 2 ? 'ew-gear-alternate' : 'ew-gear-line'}>
          <path d={`M${x(start)} ${y(startRpm)}L${x(end)} ${y(limiter)}`} />
          {index > 0 && <path className="ew-shift-line" d={`M${x(start)} ${y(limiter)}V${y(startRpm)}`} />}
          <text x={x(end)} y={y(limiter) - 9} textAnchor="middle">{index + 1}</text>
        </g>
      })}
      <text className="ew-axis-label" x="44" y="15">{t('об/мин', 'rpm')}</text>
      <text className="ew-axis-label" x="534" y="259" textAnchor="end">{t('км/ч', 'km/h')}</text>
    </svg>
    <p>{t('Предел по оборотам, без учёта сопротивления воздуха.', 'RPM limit only; aerodynamic drag is excluded.')} {t('Высшая передача', 'Top gear')}: {Math.round(limiter * wheelFactor / (ratios[ratios.length - 1] * build.tune.finalDrive))} {t('км/ч', 'km/h')}.</p>
  </figure>
}

function DynoChart({ points, redline, lang }: { points: DynoPoint[]; redline: number; lang: Language }) {
  const [sample, setSample] = useState(0)
  const t: Translate = (ru, en) => lang === 'ru' ? ru : en
  const maxRpm = Math.ceil(Math.max(redline, ...points.map(point => point.rpm)) / 1000) * 1000
  const maxHp = Math.max(100, Math.ceil(Math.max(0, ...points.map(point => point.hp)) / 100) * 100)
  const maxTorque = Math.max(100, Math.ceil(Math.max(0, ...points.map(point => point.torque)) / 100) * 100)
  const x = (rpm: number) => 47 + rpm / maxRpm * 480
  const y = (value: number, max: number) => 220 - value / max * 185
  const line = (key: 'hp' | 'torque', max: number) => points.map((point, i) => `${i ? 'L' : 'M'}${x(point.rpm).toFixed(2)} ${y(point[key], max).toFixed(2)}`).join(' ')
  const selected = points[Math.min(sample, points.length - 1)]
  return <figure className="ew-chart">
    <figcaption><span className="ew-power-key">{t('Мощность, л.с.', 'Power, hp')}</span><span className="ew-torque-key">{t('Момент, Н·м', 'Torque, Nm')}</span></figcaption>
    <svg viewBox="0 0 580 262" role="img" aria-label={t('Измеренные мощность и момент по оборотам', 'Measured power and torque against RPM')}
      onPointerMove={event => {
        if (!points.length) return
        const rect = event.currentTarget.getBoundingClientRect()
        const rpm = Math.min(1, Math.max(0, ((event.clientX - rect.left) / rect.width * 580 - 47) / 480)) * maxRpm
        let closest = 0
        points.forEach((point, i) => { if (Math.abs(point.rpm - rpm) < Math.abs(points[closest].rpm - rpm)) closest = i })
        setSample(closest)
      }}>
      {[0, 0.25, 0.5, 0.75, 1].map(fraction => <g key={fraction} className="ew-chart-grid">
        <path d={`M47 ${y(fraction, 1)}H527M${x(maxRpm * fraction)} 35V220`} />
        <text x="39" y={y(fraction, 1) + 4} textAnchor="end">{Math.round(maxHp * fraction)}</text>
        <text x="535" y={y(fraction, 1) + 4}>{Math.round(maxTorque * fraction)}</text>
        <text x={x(maxRpm * fraction)} y="240" textAnchor="middle">{Math.round(maxRpm * fraction)}</text>
      </g>)}
      {points.length > 0 && <><path className="ew-power-line" d={line('hp', maxHp)} /><path className="ew-torque-line" d={line('torque', maxTorque)} /></>}
      {selected && <><path className="ew-sample-line" d={`M${x(selected.rpm)} 35V220`} /><circle className="ew-power-point" cx={x(selected.rpm)} cy={y(selected.hp, maxHp)} r="4" /></>}
      <text className="ew-axis-label" x="527" y="258" textAnchor="end">{t('об/мин', 'rpm')}</text>
    </svg>
    {points.length > 0 ? <><Slider label={t('Точка замера', 'Measurement point')} min={0} max={points.length - 1} value={sample}
      display={`${Math.min(sample + 1, points.length)} / ${points.length}`} onChange={setSample} />
      <p className="ew-readout">{Math.round(selected.rpm)} {t('об/мин', 'rpm')} · {Math.round(selected.hp)} {t('л.с.', 'hp')} · {Math.round(selected.torque)} {t('Н·м', 'Nm')} · {selected.boost.toFixed(2)} {t('бар', 'bar')}</p></>
      : <p className="ew-empty" role="status">{t('Выполните замер: здесь появится измеренная кривая.', 'Run a pull to plot the measured curve here.')}</p>}
  </figure>
}

export function WorkPanel({ panel, sim, lang, onChange, onClose }: PanelProps) {
  const [buildTab, setBuildTab] = useState<'parts' | 'style' | 'nitrous' | 'sell'>('parts')
  const [tuneTab, setTuneTab] = useState<'base' | 'ecu' | 'gearbox'>('base')
  const [dynoTab, setDynoTab] = useState<'pull' | 'runs'>('pull')
  const [filter, setFilter] = useState<'all' | 'petrol' | 'diesel' | 'bikes'>('all')
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id)
  const [targetId, setTargetId] = useState(FINISH_TARGETS[0].id)
  const [buildName, setBuildName] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [transfer, setTransfer] = useState('')
  const [fileBusy, setFileBusy] = useState(false)
  const [result, setResult] = useState<ActionResult | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const index = lang === 'ru' ? 0 : 1
  const t: Translate = (ru, en) => index === 0 ? ru : en
  const number = (value: number, decimals = 0) => value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })
  const credits = (value: number) => `${number(value)} ${t('кр.', 'cr.')}`
  const hp = t('л.с.', 'hp')
  const rpm = t('об/мин', 'rpm')
  const bar = t('бар', 'bar')
  const category = CATEGORIES.find(item => item.id === categoryId) ?? CATEGORIES[0]
  const busy = sim.state.dyno || sim.state.run !== null
  const stopped = sim.state.mode !== 'cranking' && sim.state.speed < 0.5 && sim.state.rpm <= 1200
  const canModify = stopped && !busy
  const ecuUnlocked = ['standalone', 'motorsport'].includes(sim.build.parts.ecu)
  const ownsPart = (group: string, id: string) => (sim.save.inventory[sim.engine.id] ?? []).includes(`${group}:${id}`)
  const refillPrice = 100
  const repairPrice = Math.ceil(100 - sim.build.health) * 35
  const tune = sim.build.tune
  const baseAfr = defaultTune(sim.engine).fuel
  const perform = (action: () => ActionResult | void) => {
    const response = action()
    setResult(response ?? null)
    onChange()
    return response
  }
  const setTune = (key: keyof Tune, value: number | number[]) => perform(() => sim.setTune(key, value))
  const resetTune = (keys: (keyof Tune)[]) => {
    const base = defaultTune(sim.engine)
    let response: ActionResult | undefined
    for (const key of keys) {
      response = sim.setTune(key, base[key])
      if (!response.ok) break
    }
    setResult(null)
    onChange()
  }
  const notice = result?.message ?? sim.notice
  let content: ReactNode

  if (panel === 'engines') {
    const search = query.trim().toLocaleLowerCase()
    const engines = ENGINES.filter(engine => (filter === 'all' || (filter === 'bikes' ? engine.bike : !engine.bike && engine.fuel === filter))
      && `${engine.name} ${engine.code} ${engine.layout} ${engine.displacement}`.toLocaleLowerCase().includes(search))
    content = <>
      <div className="ew-catalogue-tools"><Tabs items={engineFilters} value={filter} onSelect={setFilter} lang={lang} label={t('Тип двигателя', 'Engine type')} />
        <label className="ew-search"><span>{t('Поиск двигателя', 'Find an engine')}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('Название или код', 'Name or code')} /></label></div>
      <p className="ew-note" role="status" aria-live="polite" aria-atomic="true">{engines.length} / {ENGINES.length} · {t('Паспортная мощность без улучшений', 'Factory power before upgrades')}</p>
      <p className="ew-note">{t('Для моделей без указанного топлива симулятор использует бензиновый профиль.', 'Unlabelled engine entries use a petrol simulator profile.')}</p>
      {!engines.length && <div className="ew-empty" role="status"><p>{t('Двигатель не найден. Измените запрос или фильтр.', 'No engines match. Change the search or filter.')}</p><button type="button" onClick={() => { setQuery(''); setFilter('all') }}>{t('Сбросить поиск', 'Clear search')}</button></div>}
      <div className="ew-engine-list">{engines.map(engine => {
        const owned = sim.save.owned.includes(engine.id)
        const equipped = sim.engine.id === engine.id
        return <article className="ew-engine-row" key={engine.id} data-selected={equipped}>
          <EngineMark engine={engine} /><div className="ew-row-copy"><h3>{engine.name} <span>{engine.code}</span></h3>
            <p>{engine.displacement} · {engine.layout} · {engine.fuelExplicit ? t('дизель', 'diesel') : t('бензиновая модель', 'petrol model')}{engine.bike ? ` · ${t('мото', 'bike')}` : ''}</p>
            <p className="ew-engine-spec"><strong>{number(engine.hp)} {hp}</strong><span>{number(engine.redline)} {rpm}</span></p></div>
          <button type="button" className={equipped ? 'ew-installed' : owned ? '' : 'ew-buy'} disabled={equipped || busy || !stopped || (!owned && sim.save.cash < engine.price)}
            onClick={() => perform(() => owned ? sim.equipEngine(engine.id) : sim.buyEngine(engine.id))}>
            {equipped ? t('Выбран', 'Equipped') : owned ? t('Выбрать', 'Equip') : `${t('Купить', 'Buy')} · ${credits(engine.price)}`}</button>
        </article>
      })}</div>
      {!stopped && <p className="ew-note">{t('Остановитесь и снизьте обороты до 1 200 перед сменой сборки.', 'Stop and lower engine speed to 1,200 rpm before changing builds.')}</p>}
    </>
  } else if (panel === 'build') {
    content = <>
      <Tabs items={buildTabs} value={buildTab} onSelect={setBuildTab} lang={lang} label={t('Разделы сборки', 'Build sections')} />
      <dl className="ew-summary"><div><dt>{t('Оценка', 'Estimate')}</dt><dd>≈ {number(sim.performance.hp)} {hp}</dd></div>
        <div><dt>{t('Предел турбины', 'Turbo ceiling')}</dt><dd>{number(sim.performance.boostCap, 2)} {bar}</dd></div>
        <div><dt>{t('Выдерживает', 'Safe boost')}</dt><dd>{number(sim.performance.safeBoost, 2)} {bar}</dd></div>
        <div><dt>{t('Безопасные обороты', 'Safe RPM')}</dt><dd>{number(sim.performance.redline)} {rpm}</dd></div></dl>
      {buildTab === 'parts' && <div className="ew-parts-layout">
        <label className="ew-mobile-category">{t('Категория детали', 'Part category')}<select value={category.id} onChange={event => setCategoryId(event.target.value)}>{CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.name[index]}</option>)}</select></label>
        <nav className="ew-categories" aria-label={t('Категории деталей', 'Part categories')}>{CATEGORIES.map(item => <button type="button" key={item.id} aria-pressed={item.id === category.id} onClick={() => setCategoryId(item.id)}>
          <span>{item.name[index]}</span><small>{getPart(item.id, sim.build.parts[item.id]).name[index]}</small></button>)}</nav>
        <section className="ew-part-options" aria-label={category.name[index]}><h3>{category.name[index]}</h3>
          {category.id === 'intake' && sim.performance.induction !== 'na' && <p className="ew-note">{t('Эти детали сохраняются в сборке, но работают только без турбонаддува.', 'These parts remain installed but only affect naturally aspirated builds.')}</p>}
          {['turbo', 'intercooler', 'bov', 'wastegate'].includes(category.id) && sim.performance.induction === 'na' && <p className="ew-note">{t('Эта категория действует только при турбонаддуве.', 'This category only takes effect with turbocharging.')}</p>}
          {sim.engine.rotors > 0 && ['head', 'cams', 'valvetrain', 'pistons', 'rods', 'crank'].includes(category.id) && <p className="ew-note">{t('Поршневые детали не влияют на роторный двигатель.', 'Piston engine parts do not affect a rotary engine.')}</p>}
          {category.parts.map(part => {
            const installed = sim.build.parts[category.id] === part.id
            const owned = ownsPart(category.id, part.id)
            const candidate = estimate(sim.engine, { ...sim.build, parts: { ...sim.build.parts, [category.id]: part.id } })
            const difference = candidate.hp - sim.performance.hp
            return <article className="ew-part-row" key={part.id} data-selected={installed}>
              <div className="ew-row-copy"><h4>{part.name[index]}</h4><p>{part.description[index]}</p>
                {!installed && <p className="ew-comparison"><span className={difference > 0.5 ? 'ew-positive' : difference < -0.5 ? 'ew-negative' : ''}>{difference > 0 ? '+' : ''}{number(difference)} {hp}</span>
                  <span>{t('выдерживает', 'safe boost')} {number(candidate.safeBoost, 2)} {bar}</span><span>{number(candidate.redline)} {rpm}</span></p>}
              </div>
              <button type="button" className={installed ? 'ew-installed' : owned ? '' : 'ew-buy'} disabled={installed || busy || !stopped || (!owned && sim.save.cash < part.price)}
                onClick={() => perform(() => owned ? sim.installPart(category.id, part.id) : sim.buyPart(category.id, part.id))}>
                {installed ? t('Установлено', 'Installed') : owned ? t('Установить', 'Install') : `${t('Купить', 'Buy')} · ${credits(part.price)}`}</button>
            </article>
          })}
        </section>
      </div>}
      {buildTab === 'style' && <div className="ew-style-layout">
        <label className="ew-field">{t('Окрашиваемая деталь', 'Finish target')}<select value={targetId} onChange={event => setTargetId(event.target.value)}>{FINISH_TARGETS.map(target => <option key={target.id} value={target.id}>{target.name[index]}</option>)}</select></label>
        <div className="ew-finishes">{FINISHES.map(finish => {
          const selected = sim.build.finishes[targetId] === finish.id
          const owned = finish.price === 0 || sim.save.finishes.includes(finish.id)
          return <button key={finish.id} type="button" aria-pressed={selected} disabled={selected || !canModify || (!owned && sim.save.cash < finish.price)} onClick={() => perform(() => sim.buyFinish(finish.id, targetId))}>
            <span className="ew-finish-sample" style={{ backgroundColor: finish.color }} aria-hidden="true" /><span><strong>{finish.name[index]}</strong>
              <small>{selected ? t('Применено', 'Applied') : owned ? t('Применить', 'Apply') : `${t('Купить и применить', 'Buy and apply')} · ${credits(finish.price)}`}</small></span>
          </button>
        })}</div>
        <fieldset className="ew-fieldset"><legend>{t('Рисунок двигателя', 'Engine art')}</legend><div className="ew-actions">
          {([{ id: 'clean', label: ['Чистый', 'Clean'] }, { id: 'classic', label: ['Классический', 'Classic'] }] as Choice<'clean' | 'classic'>[]).map(item => <button type="button" key={item.id} aria-pressed={sim.build.art === item.id} disabled={!canModify} onClick={() => perform(() => sim.setArt(item.id))}>{item.label[index]}</button>)}
        </div></fieldset>
      </div>}
      {buildTab === 'nitrous' && <section className="ew-nitrous"><h3>{t('Подача закиси азота', 'Nitrous shot')}</h3>
        <p className="ew-note">{t('Удерживайте кнопку NOS на основном экране. Большая подача быстрее расходует баллон и увеличивает нагрузку.', 'Hold NOS in the main controls. A larger shot uses the bottle faster and increases engine load.')}</p>
        <div className="ew-actions">{[25, 50, 90].map(shot => <button type="button" key={shot} aria-pressed={sim.save.nosShot === shot} disabled={busy} onClick={() => perform(() => sim.setShot(shot))}>{shot}% · +{number(sim.engine.hp * shot / 100)} {hp}</button>)}</div>
        <label className="ew-resource">{t('Баллон', 'Bottle')}<strong>{number(sim.build.nos)}%</strong><meter value={sim.build.nos} min="0" max="100">{number(sim.build.nos)}%</meter></label>
        <button type="button" disabled={sim.build.nos >= 100 || busy || sim.input.nos || sim.save.cash < refillPrice} onClick={() => perform(() => sim.refill())}>{t('Заправить баллон', 'Refill bottle')} · {credits(refillPrice)}</button>
      </section>}
      {buildTab === 'sell' && <section><h3>{t('Купленные детали', 'Owned parts')}</h3><p className="ew-note">{t('Возврат: 50% цены. Проданная установленная деталь заменяется штатной.', 'Returns 50% of the price. Selling an installed part restores its stock replacement.')}</p>
        {!CATEGORIES.some(item => item.parts.some(part => part.price > 0 && ownsPart(item.id, part.id))) && <p className="ew-empty" role="status">{t('Нет купленных деталей для продажи.', 'There are no purchased parts to sell.')}</p>}
        {CATEGORIES.flatMap(item => item.parts.filter(part => part.price > 0 && ownsPart(item.id, part.id)).map(part => <article className="ew-list-row" key={`${item.id}-${part.id}`}>
          <div className="ew-row-copy"><h4>{part.name[index]}</h4><p>{item.name[index]}{sim.build.parts[item.id] === part.id ? ` · ${t('установлено', 'installed')}` : ''}</p></div>
          <button type="button" disabled={!canModify} onClick={() => perform(() => sim.sellPart(item.id, part.id))}>{t('Продать', 'Sell')} · +{credits(Math.floor(part.price * 0.5))}</button>
        </article>))}
      </section>}
      {!stopped && buildTab !== 'nitrous' && <p className="ew-note">{t('Для изменения сборки остановитесь и снизьте обороты до 1 200.', 'Stop and lower engine speed to 1,200 rpm before changing the build.')}</p>}
    </>
  } else if (panel === 'tuning') {
    const limiterMax = Math.min(22000, Math.max(sim.engine.redline, sim.performance.redline) + 2000)
    content = <>
      <Tabs items={tuneTabs} value={tuneTab} onSelect={setTuneTab} lang={lang} label={t('Разделы настройки', 'Tuning sections')} />
      <p className="ew-note">{t('Изменения применяются сразу. Превышение безопасных пределов повреждает двигатель.', 'Changes apply immediately. Exceeding safe limits damages the engine.')}</p>
      {!stopped && <p className="ew-note">{t('Для настройки остановитесь и снизьте обороты до 1 200.', 'Stop and lower engine speed to 1,200 rpm before tuning.')}</p>}
      {tuneTab === 'base' && <div className="ew-tune-base">
        <Slider label={t('Целевой наддув', 'Boost target')} value={tune.boost} min={0} max={sim.performance.boostCap} step={0.05} display={`${number(tune.boost, 2)} ${bar}`} disabled={!canModify || sim.performance.boostCap === 0}
          hint={`${t('Выдерживает', 'Safe boost')}: ${number(sim.performance.safeBoost, 2)} ${bar}; ${t('потолок турбины', 'turbo ceiling')}: ${number(sim.performance.boostCap, 2)} ${bar}.`} warning={tune.boost > sim.performance.safeBoost} onChange={value => setTune('boost', value)} />
        <Slider label={t('Подача топлива', 'Fuel delivery')} value={baseAfr / tune.fuel} min={0.85} max={1.2} step={0.01} display={`${number(baseAfr / tune.fuel, 2)}×`} disabled={!canModify}
          hint={`${t('Воздух / топливо', 'Air / fuel')}: ${number(tune.fuel, 1)} : 1. ${t('Меньше 1×: беднее, больше 1×: богаче.', 'Below 1× is leaner; above 1× is richer.')}`} warning={sim.engine.fuel === 'diesel' ? tune.fuel < 16 : tune.fuel > 13.6} onChange={value => setTune('fuel', baseAfr / value)} />
        <Slider label={t('Опережение зажигания', 'Ignition timing')} value={tune.timing} min={-8} max={10} step={0.5} display={`${tune.timing > 0 ? '+' : ''}${number(tune.timing, 1)}°`} disabled={!canModify}
          hint={t('Большое опережение увеличивает риск детонации.', 'More advance increases the risk of knock.')} warning={tune.timing > 2} onChange={value => setTune('timing', value)} />
        <Slider label={t('Ограничитель оборотов', 'Rev limiter')} value={tune.limiter} min={Math.min(3000, sim.engine.redline)} max={limiterMax} step={50} display={`${number(tune.limiter)} ${rpm}`} disabled={!canModify}
          hint={`${t('Безопасные обороты', 'Safe RPM')}: ${number(sim.performance.redline)} ${rpm}.`} warning={tune.limiter > sim.performance.redline} onChange={value => setTune('limiter', value)} />
        <Slider label={t('Холостой ход', 'Idle speed')} value={tune.idle} min={650} max={1500} step={25} display={`${number(tune.idle)} ${rpm}`} disabled={!canModify} onChange={value => setTune('idle', value)} />
        <div className="ew-actions"><button type="button" disabled={!canModify} onClick={() => resetTune(['boost', 'fuel', 'timing', 'limiter', 'idle'])}>{t('Сбросить основные настройки', 'Reset base tune')}</button></div>
      </div>}
      {tuneTab === 'ecu' && <>
        {!ecuUnlocked && <p className="ew-note">{t('Установите автономный или гоночный ЭБУ, чтобы карта влияла на двигатель.', 'Fit a standalone or motorsport ECU to enable these maps.')}</p>}
        <div className="ew-ecu-map">{[0, 1, 2].map(zone => <section key={zone}><h3>{[t('Низкие обороты', 'Low RPM'), t('Средние обороты', 'Mid RPM'), t('Высокие обороты', 'High RPM')][zone]}</h3>
          <p className="ew-note">{[t('До 45% отсечки', 'Below 45% of limiter'), t('45–75% отсечки', '45–75% of limiter'), t('Выше 75% отсечки', 'Above 75% of limiter')][zone]}</p>
          <Slider label={t('Доля целевого наддува', 'Boost target multiplier')} value={tune.mapBoost[zone]} min={40} max={150} step={5} display={`${number(tune.mapBoost[zone])}%`} disabled={!canModify || !ecuUnlocked || sim.performance.boostCap === 0}
            hint={`${number(Math.min(sim.performance.boostCap, tune.boost * tune.mapBoost[zone] / 100), 2)} ${bar}`} warning={tune.boost * tune.mapBoost[zone] / 100 > sim.performance.safeBoost} onChange={value => setTune('mapBoost', tune.mapBoost.map((item, i) => i === zone ? value : item))} />
          <Slider label={t('Добавка зажигания', 'Timing offset')} value={tune.mapTiming[zone]} min={-8} max={8} step={0.5} display={`${tune.mapTiming[zone] > 0 ? '+' : ''}${number(tune.mapTiming[zone], 1)}°`} disabled={!canModify || !ecuUnlocked}
            hint={`${t('Суммарное опережение', 'Combined advance')}: ${number(tune.timing + tune.mapTiming[zone], 1)}°`} warning={tune.timing + tune.mapTiming[zone] > 2} onChange={value => setTune('mapTiming', tune.mapTiming.map((item, i) => i === zone ? value : item))} />
        </section>)}</div><button type="button" disabled={!canModify || !ecuUnlocked} onClick={() => resetTune(['mapBoost', 'mapTiming'])}>{t('Сбросить карту ЭБУ', 'Reset ECU map')}</button>
      </>}
      {tuneTab === 'gearbox' && <>
        <div className="ew-section-heading"><div><h3>{getPart('gearbox', sim.build.parts.gearbox).name[index]}</h3><p className="ew-note">{sim.performance.gears} {t('передач', 'gears')} · {number(sim.performance.shiftTime * 1000)} {t('мс на переключение', 'ms per shift')}</p></div>
          <div className="ew-actions">{([{ id: 'stock', label: ['Штатная', 'Stock'] }, { id: 'drag', label: ['Разгон', 'Drag'] }, { id: 'top', label: ['Скорость', 'Top speed'] }] as Choice<'stock' | 'drag' | 'top'>[]).map(item => <button type="button" key={item.id} disabled={!canModify} onClick={() => perform(() => sim.preset(item.id))}>{item.label[index]}</button>)}</div></div>
        <div className="ew-gearbox-layout"><div>
          <Slider label={t('Главная пара', 'Final drive')} value={tune.finalDrive} min={2} max={6} step={0.05} display={`${number(tune.finalDrive, 2)} : 1`} disabled={!canModify} hint={t('Большее число укорачивает все передачи.', 'A higher ratio shortens every gear.')} onChange={value => setTune('finalDrive', value)} />
          {tune.ratios.slice(0, sim.performance.gears).map((ratio, i) => <Slider key={i} label={`${t('Передача', 'Gear')} ${i + 1}`} value={ratio} min={0.35} max={6} step={0.05} display={`${number(ratio, 2)} : 1`} disabled={!canModify} onChange={value => setTune('ratios', tune.ratios.map((item, j) => j === i ? value : item))} />)}
        </div><GearChart build={sim.build} gears={sim.performance.gears} engine={sim.engine} lang={lang} /></div>
      </>}
    </>
  } else if (panel === 'dyno') {
    const last = sim.save.lastDyno
    const points = sim.state.dyno ? sim.state.dynoPoints : last?.points ?? []
    const engineName = ENGINES.find(engine => engine.id === last?.engineId)
    const canRun = sim.state.mode === 'running' && sim.state.speed < 0.5 && !busy && !sim.state.paused && sim.state.cooldown <= 0
    content = <>
      <Tabs items={[{ id: 'pull', label: ['Стенд', 'Dyno pull'] }, { id: 'runs', label: ['Скоростные заезды', 'Speed runs'] }]} value={dynoTab} onSelect={setDynoTab} lang={lang} label={t('Тип испытания', 'Test type')} />
      {dynoTab === 'pull' && <>
        <div className="ew-section-heading"><div><h3>{sim.engine.name} {sim.engine.code}</h3><p className="ew-note">{t('Полный газ до отсечки. Измерение и награда сохраняются после завершения.', 'Full throttle to the limiter. The measurement and reward are saved on completion.')}</p></div>
          <button type="button" className="ew-primary" disabled={!canRun} onClick={() => perform(() => sim.startDyno())}>{sim.state.dyno ? `${t('Замер', 'Measuring')} ${number(sim.state.dynoProgress * 100)}%` : t('Запустить замер', 'Run dyno pull')}</button></div>
        {sim.state.dyno && <progress className="ew-progress" max="1" value={sim.state.dynoProgress} aria-label={t('Прогресс замера', 'Dyno progress')} aria-valuetext={`${number(sim.state.dynoProgress * 100)}%`} />}
        {sim.state.mode !== 'running' && <p className="ew-note">{t('Сначала запустите двигатель основными органами управления.', 'Start the engine with the main controls first.')}</p>}
        {sim.state.paused && <p className="ew-note">{t('Снимите паузу перед испытанием.', 'Resume the simulation before testing.')}</p>}
        {sim.state.cooldown > 0 && <p className="ew-note">{t('Следующий замер через', 'Next test in')} {number(Math.ceil(sim.state.cooldown))} {t('с', 's')}</p>}
        <DynoChart points={points} redline={tune.limiter} lang={lang} />
        {last && <section className="ew-last-result"><h3>{t('Последний замер', 'Last pull')}{engineName ? ` · ${engineName.name}` : ''}</h3>
          <dl className="ew-summary"><div><dt>{t('Пиковая мощность', 'Peak power')}</dt><dd>{number(last.hp)} {hp}<small>{number(last.hpRpm)} {rpm}</small></dd></div>
            <div><dt>{t('Пиковый момент', 'Peak torque')}</dt><dd>{number(last.torque)} {t('Н·м', 'Nm')}<small>{number(last.torqueRpm)} {rpm}</small></dd></div>
            <div><dt>{t('Наддув', 'Boost')}</dt><dd>{number(last.boost, 2)} {bar}</dd></div><div><dt>{t('Награда', 'Reward')}</dt><dd>{credits(last.reward)}</dd></div></dl>
          <button type="button" onClick={() => download(['rpm,hp,torque_nm,boost_bar', ...last.points.map(point => `${point.rpm},${point.hp},${point.torque},${point.boost}`)].join('\n'), `engine-lab-dyno-${last.date}.csv`, 'text/csv;charset=utf-8')}>{t('Скачать точки CSV', 'Download points as CSV')}</button>
        </section>}
        <section><h3>{t('Личные рекорды стенда', 'Personal dyno records')}</h3>
          {!Object.keys(sim.save.bestDyno).length && <p className="ew-empty" role="status">{t('Пока нет завершённых замеров.', 'No completed pulls yet.')}</p>}
          {ENGINES.filter(engine => sim.save.bestDyno[engine.id] > 0).sort((a, b) => sim.save.bestDyno[b.id] - sim.save.bestDyno[a.id]).map(engine => <div className="ew-record-row" key={engine.id}><span>{engine.name} {engine.code}</span><strong>{number(sim.save.bestDyno[engine.id])} {hp}</strong></div>)}
        </section>
      </>}
      {dynoTab === 'runs' && <>
        <p className="ew-note">{t('Остановитесь перед стартом. Удерживайте газ, пока заезд не завершится. Для отмены используйте кнопку ниже.', 'Come to a stop before starting. Hold the main gas control until the run ends. Use the button below to cancel.')}</p>
        {runs.map(run => <article className="ew-run-row" key={run.kind}>
          <div className="ew-row-copy"><h3>{run.label[index]}</h3><p>{run.description[index]}</p><p>{t('Личный рекорд', 'Personal best')}: <strong>{sim.save.records[run.kind] !== undefined ? `${number(sim.save.records[run.kind]!, run.kind === 'top-speed' ? 1 : 2)} ${run.kind === 'top-speed' ? t('км/ч', 'km/h') : t('с', 's')}` : t('нет заезда', 'no run yet')}</strong></p></div>
          <button type="button" disabled={busy || sim.state.paused || sim.state.speed >= 0.5 || sim.state.cooldown > 0 || sim.build.health <= 0} onClick={() => perform(() => sim.startRun(run.kind))}>{sim.state.run === run.kind ? t('Заезд идёт', 'Running') : t('Старт', 'Start run')}</button>
        </article>)}
        {sim.state.run && <div className="ew-running"><p>{runs.find(run => run.kind === sim.state.run)?.label[index]} · {number(sim.state.runTime, 1)} {t('с', 's')} · {number(sim.state.speed)} {t('км/ч', 'km/h')}</p><button type="button" onClick={() => perform(() => sim.cancelRun())}>{t('Отменить заезд', 'Cancel run')}</button></div>}
        {sim.save.lastRun && <p className="ew-note">{t('Последний результат', 'Last result')}: {runs.find(run => run.kind === sim.save.lastRun!.kind)?.label[index]} · {number(sim.save.lastRun.value, sim.save.lastRun.kind === 'top-speed' ? 1 : 2)} {sim.save.lastRun.kind === 'top-speed' ? t('км/ч', 'km/h') : t('с', 's')} · +{credits(sim.save.lastRun.reward)}</p>}
        {sim.state.cooldown > 0 && <p className="ew-note">{t('До следующего испытания', 'Next test in')}: {number(Math.ceil(sim.state.cooldown))} {t('с', 's')}</p>}
      </>}
    </>
  } else if (panel === 'career') {
    const stats = sim.save.stats
    const unlocked = ACHIEVEMENTS.filter(achievement => achievement.progress(sim.save) >= 1).length
    content = <>
      <dl className="ew-summary"><div><dt>{t('Время в симуляторе', 'Simulation time')}</dt><dd>{Math.floor(stats.seconds / 3600)} {t('ч', 'h')} {Math.floor(stats.seconds / 60) % 60} {t('мин', 'min')}</dd></div>
        <div><dt>{t('Пройдено', 'Distance')}</dt><dd>{number(stats.distance / 1000, 1)} {t('км', 'km')}</dd></div><div><dt>{t('Замеры / заезды', 'Pulls / runs')}</dt><dd>{stats.dynos} / {stats.runs}</dd></div><div><dt>{t('Заработано', 'Earned')}</dt><dd>{credits(stats.earned)}</dd></div></dl>
      <div className="ew-section-heading"><h3>{t('Достижения', 'Achievements')}</h3><span className="ew-note">{unlocked} / {ACHIEVEMENTS.length} {t('выполнено', 'complete')}</span></div>
      <div className="ew-achievements">{ACHIEVEMENTS.map(achievement => {
        const progress = Math.max(0, Math.min(1, achievement.progress(sim.save)))
        const claimed = sim.save.claimed.includes(achievement.id)
        return <article className="ew-achievement" key={achievement.id}><div className="ew-row-copy"><h4>{achievement.name[index]}</h4><p>{achievement.description[index]}</p>
          <div className="ew-achievement-progress"><progress max="1" value={progress} aria-label={`${achievement.name[index]}: ${number(progress * 100)}%`} /><span>{number(progress * 100)}%</span></div></div>
          <button type="button" className={claimed ? 'ew-installed' : ''} disabled={claimed || progress < 1} onClick={() => perform(() => sim.claimAchievement(achievement.id))}>{claimed ? t('Получено', 'Claimed') : `${t('Получить', 'Claim')} ${credits(achievement.reward)}`}</button>
        </article>
      })}</div>
      <dl className="ew-stats"><div><dt>{t('Запуски двигателя', 'Engine starts')}</dt><dd>{number(stats.starts)}</dd></div><div><dt>{t('Переключения передач', 'Gear changes')}</dt><dd>{number(stats.shifts)}</dd></div>
        <div><dt>{t('Ремонты', 'Repairs')}</dt><dd>{number(stats.repairs)}</dd></div><div><dt>{t('Закись азота', 'Nitrous time')}</dt><dd>{number(stats.nosSeconds, 1)} {t('с', 's')}</dd></div>
        <div><dt>{t('Максимальная мощность', 'Highest power')}</dt><dd>{number(stats.maxHp)} {hp}</dd></div><div><dt>{t('Максимальный наддув', 'Highest boost')}</dt><dd>{number(stats.maxBoost, 2)} {bar}</dd></div></dl>
    </>
  } else if (panel === 'garage') {
    content = <>
      <form className="ew-save-form" onSubmit={event => {
        event.preventDefault()
        const response = perform(() => sim.saveBuild(buildName.trim()))
        if (response?.ok) setBuildName('')
      }}><label className="ew-field">{t('Название сборки', 'Build name')}<input value={buildName} maxLength={40} placeholder={t('Например, уличный турбо', 'For example, street turbo')} onChange={event => setBuildName(event.target.value)} /></label>
        <button type="submit" disabled={!buildName.trim() || sim.save.garage.length >= 24 || busy}>{t('Сохранить сборку', 'Save build')}</button></form>
      <p className="ew-note">{sim.save.garage.length} / 24 · {t('Сохраняются двигатель, детали, окраска и настройки.', 'Saves the engine, parts, finishes and tuning.')}</p>
      {!sim.save.garage.length && <p className="ew-empty" role="status">{t('Гараж пуст. Дайте текущей сборке название и сохраните её.', 'The garage is empty. Name the current build and save it.')}</p>}
      {sim.save.garage.length >= 24 && <p className="ew-note" role="status">{t('Гараж заполнен. Удалите сборку, чтобы сохранить новую.', 'The garage is full. Delete a build before saving another.')}</p>}
      {sim.save.garage.map(saved => {
        const engine = ENGINES.find(item => item.id === saved.engineId)
        return <article className="ew-garage-row" key={saved.id}><div className="ew-row-copy"><h3>{saved.name}</h3><p>{engine?.name} {engine?.code} · ≈ {number(saved.hp)} {hp}</p><small>{new Date(saved.created).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US')}</small></div>
          <div className="ew-actions"><button type="button" disabled={busy || !stopped} onClick={() => perform(() => sim.loadBuild(saved.id))}>{t('Загрузить', 'Load')}</button>
            <button type="button" onClick={() => {
              const text = sim.exportBuild(saved.id)
              setTransfer(text)
              download(text, `engine-lab-build-${saved.id}.json`, 'application/json')
              setResult({ ok: true, message: ['Сборка подготовлена к скачиванию и вставлена в поле JSON.', 'Build is ready to download and has been copied into the JSON field.'] })
              onChange()
            }}>{t('Экспорт', 'Export')}</button>
            {deleteId === saved.id ? <><button type="button" className="ew-danger" onClick={() => { perform(() => sim.deleteBuild(saved.id)); setDeleteId(null) }}>{t('Подтвердить удаление', 'Confirm delete')}</button><button type="button" onClick={() => setDeleteId(null)}>{t('Отмена', 'Cancel')}</button></>
              : <button type="button" onClick={() => setDeleteId(saved.id)}>{t('Удалить', 'Delete')}</button>}</div>
        </article>
      })}
      <section className="ew-transfer"><h3>{t('Перенести сборку', 'Transfer a build')}</h3>
        <label className="ew-field">{t('Конфигурация JSON', 'Build JSON')}<textarea value={transfer} onChange={event => setTransfer(event.target.value)} spellCheck={false} rows={5} placeholder={t('Вставьте экспортированную конфигурацию или откройте JSON-файл.', 'Paste an exported build or open a JSON file.')} /></label>
        <div className="ew-actions"><button type="button" disabled={!transfer.trim() || busy || fileBusy} onClick={() => perform(() => sim.importBuild(transfer))}>{t('Импортировать', 'Import build')}</button>
          <label className="ew-file-label" aria-busy={fileBusy}>{fileBusy ? t('Чтение файла…', 'Reading file…') : t('Открыть JSON-файл', 'Open JSON file')}<input ref={fileInput} type="file" accept=".json,application/json" disabled={fileBusy || busy} onChange={async event => {
            const file = event.target.files?.[0]
            if (!file) return
            setFileBusy(true)
            try {
              if (file.size > 1_000_000) {
                setResult({ ok: false, message: ['Файл больше 1 МБ. Выберите экспортированную сборку JSON.', 'The file is larger than 1 MB. Choose an exported build JSON.'] })
              } else {
                setTransfer(await file.text())
                setResult({ ok: true, message: ['Файл прочитан. Нажмите «Импортировать», чтобы проверить и добавить сборку.', 'File read. Select “Import build” to validate and add the build.'] })
              }
            } catch {
              setResult({ ok: false, message: ['Не удалось прочитать файл. Выберите его снова или вставьте текст.', 'The file could not be read. Select it again or paste its contents.'] })
            } finally {
              setFileBusy(false)
              if (fileInput.current) fileInput.current.value = ''
            }
          }} /></label>
        </div>
      </section>
    </>
  } else {
    const upgradePrice = Math.round(1000 * (sim.save.shopLevel + 1) ** 1.65)
    content = <>
      <p className="ew-note">{t('Все покупки за игровые кредиты. Доход начисляется только при открытом работающем симуляторе.', 'All purchases use game credits. Income accrues only while the simulator is open and running.')}</p>
      <section className="ew-shop-row"><div className="ew-row-copy"><h3>{t('Доход мастерской', 'Workshop income')}</h3><p>{t('Уровень', 'Level')} {sim.save.shopLevel}</p><p>{t('Повысить постоянный доход во время игры.', 'Increase ongoing income during play.')}</p></div>
        <button type="button" className="ew-buy" disabled={sim.save.shopLevel >= 10 || sim.save.cash < upgradePrice} onClick={() => perform(() => sim.upgradeShop())}>{sim.save.shopLevel >= 10 ? t('Максимальный уровень', 'Maximum level') : `${t('Улучшить', 'Upgrade')} · ${credits(upgradePrice)}`}</button></section>
      <section className="ew-shop-row"><div className="ew-row-copy"><h3>{t('Заправка закисью азота', 'Nitrous refill')}</h3><p>{t('Осталось в баллоне', 'Bottle remaining')}: {number(sim.build.nos)}%</p></div>
        <button type="button" disabled={sim.build.nos >= 100 || busy || sim.input.nos || sim.save.cash < refillPrice} onClick={() => perform(() => sim.refill())}>{t('Заправить баллон', 'Refill bottle')} · {credits(refillPrice)}</button></section>
      <section className="ew-shop-row"><div className="ew-row-copy"><h3>{t('Ремонт двигателя', 'Engine repair')}</h3><p>{t('Состояние', 'Condition')}: {number(sim.build.health)}%</p></div>
        <button type="button" disabled={sim.build.health >= 100 || busy || !stopped || sim.save.cash < repairPrice} onClick={() => perform(() => sim.repair())}>{sim.build.health >= 100 ? t('Ремонт не требуется', 'No repair needed') : `${t('Отремонтировать', 'Repair engine')} · ${credits(repairPrice)}`}</button></section>
    </>
  }

  return <section className="engine-work" aria-labelledby={headingId}>
    <header className="ew-header"><div><h2 id={headingId}>{titles[panel][index]}</h2><p>{sim.engine.name} {sim.engine.code}</p></div>
      <button type="button" className="ew-close" onClick={onClose} aria-label={t('Закрыть панель и вернуться к двигателю', 'Close panel and return to engine')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
    <div className="ew-body" role="region" aria-label={t('Содержимое панели', 'Panel content')} tabIndex={0}>{notice && <p className={`ew-notice${result?.ok === false ? ' ew-error' : ''}`} role={result?.ok === false ? 'alert' : 'status'}>{notice[index]}</p>}
      {sim.storageError && <p className="ew-notice ew-error" role="alert">{t('Браузер не сохранил прогресс. Экспортируйте сборку из гаража.', 'The browser could not save progress. Export your build from the garage.')}</p>}
      {content}
    </div>
  </section>
}
