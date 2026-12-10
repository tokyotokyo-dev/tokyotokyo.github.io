/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLocale, formatNumber, t } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { AudioLines, Pause, Play, RotateCcw, VolumeX } from '../shared/icons'
import { AppHeader, haptic, readLocal, writeLocal, useAnimation } from '../shared/experience'
import '../shared/independent.css'
import { attack, buy, CORE_NAMES, critChance, droneDamage, freshGame, HEALTH, LAYER_NAMES, laserDamage, LIMITS, price, restore, SAVE_KEY, type Game, type Impact, type Upgrade } from './engine'
import './style.css'

const num = (n: number) => formatNumber(Math.round(n))
const clock = (s: number) => `${Math.floor(s / 60).toString().padStart(2, '0')}:${Math.floor(s % 60).toString().padStart(2, '0')}`
const point = (r: number, a: number) => [300 + r * Math.cos(a * Math.PI / 180), 300 + r * Math.sin(a * Math.PI / 180)]
function sector(r: number, width: number, start: number, end: number) {
  const a = point(r, start), b = point(r, end), c = point(r - width, end), d = point(r - width, start)
  return `M${a} A${r},${r} 0 0 1 ${b} L${c} A${r - width},${r - width} 0 0 0 ${d} Z`
}
const RADII = [218, 174, 131, 54]
function armorRadius(core: number, radius: number, angle: number) {
  if (core === 1) return radius + 12 * Math.cos((angle + 90) * Math.PI / 30)
  const sides = core === 2 ? 6 : 12
  const turn = 360 / sides
  const local = ((angle + 90 + turn / 2) % turn + turn) % turn - turn / 2
  return radius * Math.cos(Math.PI / sides) / Math.cos(local * Math.PI / 180)
}
function armorPoint(core: number, radius: number, angle: number) {
  return point(armorRadius(core, radius, angle), angle)
}
function armorPlate(core: number, radius: number, width: number, start: number, end: number) {
  const steps = Math.max(2, Math.ceil((end - start) / 3))
  const outer = Array.from({ length: steps + 1 }, (_, i) => armorPoint(core, radius, start + (end - start) * i / steps))
  const inner = Array.from({ length: steps + 1 }, (_, i) => armorPoint(core, radius - width, end - (end - start) * i / steps))
  return `M${[...outer, ...inner].map(p => p.join(',')).join(' L')}Z`
}
type Shot = { id: number; core: number; layer: number; critical: boolean }
type Effect = Impact & { id: number; born: number; x: number; y: number }
const COMPACT_LAYER_NAMES = {
  ru: ['Внешн.', 'Щит', 'Внутр.', 'Ядро'],
  en: ['Outer', 'Shield', 'Inner', 'Core'],
} as const

function Mechanism({ game, firing, shot }: { game: Game; firing: boolean; shot: Shot | null }) {
  const target = armorPoint(shot?.core ?? game.core, RADII[shot?.layer ?? game.layer], 135)
  const mounts = game.core === 0 ? 4 : 6
  return <svg className={`core-mechanism core-construction-${game.core}`} viewBox="0 0 600 600" aria-hidden="true">
    <defs>
      <radialGradient id="core-lens"><stop stopColor="#e3ffff"/><stop offset=".18" stopColor="#7cf7ff"/><stop offset=".65" stopColor="#20b8c8"/><stop offset="1" stopColor="#073c4a"/></radialGradient>
      <linearGradient id="core-steel" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#54616b"/><stop offset=".24" stopColor="#1f2c33"/><stop offset=".55" stopColor="#10191f"/><stop offset="1" stopColor="#3b4a53"/></linearGradient>
      <linearGradient id="core-edge" x2="0" y2="1"><stop stopColor="#8a9ba5"/><stop offset="1" stopColor="#1a252b"/></linearGradient>
      <radialGradient id="core-halo"><stop stopColor="#39eaff" stopOpacity=".15"/><stop offset="1" stopColor="#39eaff" stopOpacity="0"/></radialGradient>
      <filter id="core-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <circle cx="300" cy="300" r="280" fill="url(#core-halo)"/>
    <g className="core-chassis">
      <path d={armorPlate(game.core, 250, 25, 0, 360)} fill="#111b20" stroke="#42535b" strokeWidth="2"/>
      {Array.from({ length: mounts }, (_, i) => <g key={i} transform={`rotate(${i * 360 / mounts} 300 300)`}>
        {game.core === 0 ? <>
          <path d="M263 80 V40 L277 26 H323 L337 40 V80 L322 92 H278Z" fill="url(#core-steel)" stroke="#667881" strokeWidth="2"/>
          <path d="M279 41 H321 V65 H279Z" fill="#070e12"/><path d="M285 47 H315 M285 54 H315 M285 61 H315" stroke="#6f8a96" strokeWidth="3"/>
          <circle cx="272" cy="75" r="3" fill="#9aaab1"/><circle cx="328" cy="75" r="3" fill="#9aaab1"/>
        </> : game.core === 1 ? <>
          <path d="M276 88 Q248 49 276 25 H324 Q352 49 324 88" fill="url(#core-steel)" stroke="#718891" strokeWidth="2"/>
          <path d="M283 77 Q268 51 284 38 H316 Q332 51 317 77" fill="none" stroke="#54b2c3" strokeWidth="5"/>
          <path d="M290 76 V41 M300 76 V38 M310 76 V41" stroke="#193c48" strokeWidth="4"/>
        </> : <>
          <path d="M261 91 L259 42 L281 16 H319 L341 42 L339 91 L319 107 H281Z" fill="url(#core-steel)" stroke="#76858d" strokeWidth="2"/>
          <path d="M273 66 L274 43 L287 28 H313 L326 43 L327 66 L313 79 H287Z" fill="#10191e" stroke="#566970"/>
          <path d="M285 43 H315 V58 H285Z" fill="#334a55"/><path d="M291 44 V56 M300 44 V56 M309 44 V56" stroke="#a9c8d0" strokeWidth="3"/>
        </>}
      </g>)}
      {Array.from({ length: 24 }, (_, i) => <path key={i} d={armorPlate(game.core, 244, 7, i * 15 + 4, i * 15 + 6)} fill="#738b95"/>)}
    </g>
    {[218, 174, 131].map((radius, ring) => {
      const count = (game.core === 2 ? [18, 12, 6] : game.core === 1 ? [12, 18, 12] : [12, 16, 12])[ring]
      const active = game.layer === ring && !game.won
      const gone = game.layer > ring || game.won
      const fraction = active ? game.hp / HEALTH[game.core][game.layer] : 1
      return <g key={ring} className={`core-ring core-ring-${ring}${gone ? ' is-destroyed' : ''}`}>
        <path d={armorPlate(game.core, radius, 34, 0, 360)} fill="#0a1217" stroke="#31434c" strokeWidth="1"/>
        {Array.from({ length: count }, (_, i) => {
          const alive = !gone && (i + .25) / count <= fraction
          const start = i * 360 / count + 1.2, end = (i + 1) * 360 / count - 1.2
          return <g key={i} className={`core-armor-segment${alive ? ' is-intact' : ' is-lost'}`}>
            {alive && <>
            <path d={armorPlate(game.core, radius, 31, start, end)} fill="url(#core-steel)" stroke="url(#core-edge)" strokeWidth="1.2"/>
            <path d={armorPlate(game.core, radius - 4, ring === 1 ? 6 : 3, start + 2, end - 2)} fill={active ? '#71edff' : '#426573'}/>
            <path d={armorPlate(game.core, radius - 24, 3, start + 2, end - 2)} fill="#040a0e"/>
            <g transform={`rotate(${(i + .5) * 360 / count} 300 300)`}>
              {i % 3 === 0 && <path d={`M294 ${300 - radius + 8} l6 2 m-9 3 l12 3 m-5 -6 l7 2`} fill="none" stroke="#8c9aa0" strokeWidth=".65" opacity=".4"/>}
              {i % 5 === 1 && <path d={`M296 ${300 - radius} l4 5 l4 -5 m-5 17 l-3 5 l6 2`} fill="#060d10" stroke="#45555d" strokeWidth=".6"/>}
              <path d={`M289 ${300 - radius + 29} h12`} stroke="#677a84" strokeWidth=".8" opacity=".45"/>
            </g>
            {i % 2 === 0 && <circle cx={armorPoint(game.core, radius - 16, (i + .5) * 360 / count)[0]} cy={armorPoint(game.core, radius - 16, (i + .5) * 360 / count)[1]} r="2.7" fill="#7c9099"/>}
            </>}
            {!alive && <path d={armorPlate(game.core, radius - 18, 5, start + 3, end - 3)} fill="#29404a"/>}
          </g>
        })}
        {active && <path d={armorPlate(game.core, radius + 5, 2, -90, -90 + Math.max(.01, fraction * 360))} fill="#65efff"/>}
      </g>
    })}
    <g className="core-heart">
      <circle cx="300" cy="305" r="95" fill="#020707"/>
      <circle cx="300" cy="300" r="93" fill="#11232b" stroke="#5a7683" strokeWidth="2"/>
      <circle cx="300" cy="300" r="82" fill="#061116" stroke="#314c57" strokeWidth="9"/>
      <g className="core-turbine">
        {Array.from({ length: 12 }, (_, i) => <path key={i} d="M303 224 L324 226 L342 254 L320 248Z" transform={`rotate(${i * 30} 300 300)`} fill="url(#core-steel)" stroke="#62818c" strokeWidth="1"/>)}
      </g>
      <circle className="core-energy-glow" cx="300" cy="300" r="59" fill="#3ddff5" filter="url(#core-glow)"/>
      <circle cx="300" cy="300" r="54" fill="url(#core-lens)"/>
      <path d="M300 253 L341 276 V324 L300 347 L259 324 V276Z" fill="none" stroke="#c4ffff" strokeWidth="1.2" opacity=".75"/>
      {Array.from({ length: 6 }, (_, i) => <path key={i} d="M300 248L332 266L323 290L308 279L285 272Z" transform={`rotate(${i * 60} 300 300)`} fill="url(#core-steel)" stroke="#7ca4ae" strokeWidth=".8"/>)}
      <circle cx="300" cy="300" r="25" fill="#07414c" stroke="#9df6ff" strokeWidth="1.5"/>
      <circle cx="300" cy="300" r="18" fill="url(#core-lens)"/>
      <path d="M296 287V313 M300 284V316 M304 287V313" fill="none" stroke="#d4ffff" strokeWidth="2"/>
    </g>
    {shot && <g className={`core-laser-shot${shot.critical ? ' is-critical' : ''}`} key={shot.id}>
      <path d={`M110 490 L${target}`} stroke="currentColor" strokeWidth={2 + game.laser * .3}/>
      <circle cx={target[0]} cy={target[1]} r={shot.critical ? 15 : 9} fill="none" stroke="currentColor" strokeWidth="3"/>
      <path d={`M${target[0] - 15} ${target[1]} h30 M${target[0]} ${target[1] - 15} v30`} stroke="currentColor" strokeWidth="1"/>
    </g>}
    <g className="core-emitter" transform="translate(70 530) rotate(45)">
      <path d="M-27 22 L-31-6 L-19-20 H19 L31-6 L27 22Z" fill="url(#core-steel)" stroke="#8b9ca4" strokeWidth="2"/>
      <path d="M-14-14 V-49 L-8-57 H8 L14-49 V-14Z" fill="#263943" stroke="#7d98a3" strokeWidth="2"/>
      <path d="M-7-29 V-48 H7 V-29Z" fill={game.laser ? '#8df4ff' : '#52727f'}/>
      {Array.from({ length: game.laser }, (_, i) => <path key={i} d={`M${i % 2 ? 17 : -24} ${10 - Math.floor(i / 2) * 5} h7`} stroke="#8df4ff" strokeWidth="3"/>)}
      <circle cy="6" r="8" fill="#0d1c23" stroke={game.crit ? '#ffbf80' : '#748c98'} strokeWidth="2"/>
      {Array.from({ length: game.crit }, (_, i) => <path key={i} d="M0 -12 V-16" transform={`rotate(${190 + i * 23} 0 6)`} stroke="#ffbf80" strokeWidth="2"/>)}
    </g>
    {Array.from({ length: game.drones }, (_, i) => <g key={i} className="core-drone-orbit" style={{ '--drone-offset': `${i * 360 / game.drones}deg` } as CSSProperties}>
      {firing && <path className="core-drone-beam" d={`M300 54 L300 ${300 - armorRadius(game.core, RADII[game.layer], -90)}`} stroke="#94faff" strokeWidth="2"/>}
      <g transform="translate(300 40)"><path d="M-22 8 L-30-8 L-12-5 L0-14 L12-5 L30-8 L22 8 L8 6 L0 17 L-8 6Z" fill="#202f37" stroke="#80d8e7" strokeWidth="1.5"/><path d="M-17-2H-8 M8-2H17" stroke="#76efff" strokeWidth="3"/><circle cy="3" r="5" fill="#a5f9ff"/><path d="M-20-7L-20-16 M20-7L20-16" stroke="#607b86" strokeWidth="2"/></g>
    </g>)}
  </svg>
}

function App() {
  const locale = useLocale()
  const copy = (ru: string, en: string) => locale === 'ru' ? ru : en
  const [initial] = useState(() => {
    const raw = readLocal<unknown>(SAVE_KEY, null)
    return { saved: restore(raw), invalid: raw !== null && restore(raw) === null }
  })
  const [game, setGame] = useState<Game>(() => initial.saved ?? freshGame())
  const current = useRef(game)
  const [paused, setPaused] = useState(Boolean(initial.saved?.started && !initial.saved.won))
  const [sound, setSound] = useState(false)
  const [notice, setNotice] = useState(initial.invalid ? 'Сохранение повреждено. Начат новый взлом.' : '')
  const [effects, setEffects] = useState<Effect[]>([])
  const [firing, setFiring] = useState(false)
  const [shot, setShot] = useState<Shot | null>(null)
  const [shake, setShake] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const audio = useRef<AudioContext | null>(null)
  const scene = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const pulse = useRef({ time: 0, drone: 0, save: 0, lastShot: 0, lastTap: 0, lastCrit: 0, lastEffect: 0, notice: 0 })

  const commit = (next: Game) => { current.current = next; setGame(next) }
  const persist = () => writeLocal(SAVE_KEY, current.current)
  useEffect(() => {
    const save = () => writeLocal(SAVE_KEY, current.current)
    const visibility = () => { if (document.hidden) { save(); if (current.current.started && !current.current.won) setPaused(true) } }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', save)
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const motion = () => setReduced(media.matches)
    media.addEventListener('change', motion)
    return () => { save(); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', save); media.removeEventListener('change', motion); void audio.current?.close() }
  }, [])

  function tone(critical: boolean) {
    if (!sound) return
    try {
      const ctx = audio.current ??= new AudioContext()
      void ctx.resume()
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.type = 'sine'; osc.frequency.setValueAtTime(critical ? 580 : 170, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(critical ? 150 : 45, ctx.currentTime + .1)
      gain.gain.setValueAtTime(.055, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .13)
      osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .14)
    } catch { setSound(false) }
  }
  function hit(source: 'tap' | 'drone') {
    if (paused || current.current.won) return
    const targetCore = current.current.core, targetLayer = current.current.layer
    const { game: next, impact } = attack(current.current, source)
    commit(next)
    const now = performance.now()
    if (source === 'tap' || now - pulse.current.lastEffect > 180) {
      pulse.current.lastEffect = now
      const target = armorPoint(targetCore, RADII[targetLayer], source === 'tap' ? 135 : -90)
      setEffects(old => [...old.slice(-9), { ...impact, id: now + Math.random(), born: now, x: target[0] / 6, y: target[1] / 6 - 5 }])
    }
    if (source === 'tap') {
      pulse.current.lastTap = now
      setShot({ id: now, core: targetCore, layer: targetLayer, critical: impact.critical })
      haptic(impact.critical ? 'medium' : 'light'); tone(impact.critical)
    }
    if (impact.critical) { pulse.current.lastCrit = now; setShake(true) }
    if (impact.broken) {
      setNotice(impact.won ? 'Все три ядра вскрыты.' : `Слой разрушен · +${num(impact.bonus)} бит`)
      pulse.current.notice = now; persist()
    }
  }
  useAnimation(dt => {
    const p = pulse.current, now = performance.now()
    p.time += dt
    if (p.time < .1) return
    const step = p.time; p.time = 0
    setEffects(old => old.some(e => now - e.born > 850) ? old.filter(e => now - e.born <= 850) : old)
    if (now - p.lastCrit > 160) setShake(false)
    if (now - p.lastShot > 160) setFiring(false)
    if (now - p.lastTap > 220) setShot(null)
    if (p.notice > 0 && now - p.notice > 2600) { setNotice(''); p.notice = 0 }
    if (paused || !current.current.started || current.current.won) return
    commit({ ...current.current, elapsed: current.current.elapsed + step })
    p.drone += step
    if (p.drone >= .85 && current.current.drones > 0) {
      p.drone %= .85
      p.lastShot = now; setFiring(true)
      for (let i = 0; i < current.current.drones && !current.current.won; i++) hit('drone')
    }
    p.save += step
    if (p.save >= 1) { p.save = 0; persist() }
  })

  function upgrade(kind: Upgrade) {
    if (paused) return
    const next = buy(current.current, kind)
    if (next === current.current) return
    commit(next); persist(); haptic('light')
  }
  function restart() {
    commit(freshGame()); setPaused(false); setEffects([]); setNotice(''); setFiring(false); setShot(null); setShake(false)
    pulse.current.drone = 0; pulse.current.time = 0; persist(); dialog.current?.close()
    scene.current?.focus()
  }
  function togglePause() { setPaused(value => !value); pulse.current.time = 0; persist() }
  const hpMax = HEALTH[game.core][game.layer]
  const upgrades: { kind: Upgrade; title: string; change: string; detail: string }[] = [
    { kind: 'laser', title: 'Лазер', change: `${num(laserDamage(game))} → ${num(laserDamage({ ...game, laser: game.laser + 1 }))}`, detail: 'урона за удар' },
    { kind: 'drones', title: 'Дроны', change: `${game.drones} → ${game.drones + 1}`, detail: `${num(droneDamage(game))} урона каждые 0,85 с` },
    { kind: 'crit', title: 'Критический удар', change: `${critChance(game)}% → ${critChance(game) + 5}%`, detail: 'шанс тройного урона' },
  ]

  return <div className="core-app" data-core={game.core + 1} data-layer={game.layer} data-hp={game.hp} data-bits={game.bits} data-damage={game.damage} data-taps={game.taps} data-crits={game.crits} data-drones={game.drones} data-laser={game.laser} data-crit={game.crit} data-elapsed={game.elapsed.toFixed(2)} data-paused={paused} data-won={game.won}>
    <div className="core-shell">
      <AppHeader title="Взломщик ядра"/>
      <main className="core-workspace">
        <section className="core-play" aria-label="Механическое ядро">
          <div className="core-mission">
              <ol className="core-route" aria-label="Прогресс взлома">{CORE_NAMES.map((name, i) => <li key={name} className={i < game.core || game.won ? 'is-complete' : i === game.core ? 'is-current' : ''} aria-current={i === game.core ? 'step' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true">{i < game.core || game.won ? <path d="M4 12L9 17L20 6"/> : i === 0 ? <path d="M5 3H19L22 6V18L19 21H5L2 18V6Z M7 7H17V17H7Z"/> : i === 1 ? <path d="M8 2H16L17 6L21 7V17L17 18L16 22H8L7 18L3 17V7L7 6Z M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12"/> : <path d="M12 1L22 6V18L12 23L2 18V6Z M12 6L17 9V15L12 18L7 15V9Z"/>}</svg>{name}</li>)}</ol>
            <div className="core-game-controls">
              <div className="core-clock"><span>Время</span><strong>{clock(game.elapsed)}</strong></div>
              <button className="core-icon-button" onClick={() => setSound(!sound)} aria-label={sound ? 'Выключить звук' : 'Включить звук'} aria-pressed={sound} title={sound ? 'Выключить звук' : 'Включить звук'}>{sound ? <AudioLines size={19}/> : <VolumeX size={19}/>}</button>
              <button className="core-icon-button" onClick={togglePause} disabled={!game.started || game.won} aria-label={paused ? 'Продолжить' : 'Пауза'} title={paused ? 'Продолжить' : 'Пауза'}>{paused ? <Play size={18}/> : <Pause size={18}/>}</button>
            </div>
            </div>
            <div className="core-combat-layout">
              <div className="core-reactor-column">
                <div className={`core-stage${!game.started || paused || game.won ? ' is-still' : ''}${shake && !reduced ? ' is-impact' : ''}`}>
                <button ref={scene} className="core-hit" aria-label="Ударить по ядру" onClick={() => hit('tap')} disabled={paused || game.won}>
                  <Mechanism game={game} firing={firing && !paused && !game.won} shot={!paused && !game.won ? shot : null}/>
                </button>
                <div className="core-effects" aria-hidden="true">{!paused && !game.won && effects.map(e => <div className={`core-damage${e.critical ? ' is-critical' : ''}${reduced ? ' is-reduced' : ''}`} key={e.id} style={{ left: `${e.x}%`, top: `${e.y}%` }}><span>{e.critical && 'Крит '}{num(e.damage)}</span>{e.broken && <small>+{num(e.bonus)} бит</small>}{!reduced && <i className={`core-sparks${e.broken ? ' is-burst' : ''}`}/>}</div>)}</div>
                {paused && !game.won && <div className="core-interruption"><Pause size={24}/><h2>{initial.saved && game.damage === initial.saved.damage ? 'Взлом сохранён' : 'Пауза'}</h2><p>Прогресс и время остановлены.</p><button className="core-primary" onClick={togglePause}><Play size={16}/> Продолжить взлом</button></div>}
                {game.won && <div className="core-victory"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3L43 14V35L24 46L5 35V14Z" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M14 24L21 31L35 17" fill="none" stroke="currentColor" strokeWidth="3"/></svg><h2>Доступ получен</h2><p>Все три ядра вскрыты</p><dl><div><dt>Время</dt><dd>{clock(game.elapsed)}</dd></div><div><dt>Урон</dt><dd>{num(game.damage)}</dd></div><div><dt>Криты</dt><dd>{num(game.crits)}</dd></div><div><dt>Удары</dt><dd>{num(game.taps)}</dd></div></dl><button className="core-primary" onClick={restart}><RotateCcw size={16}/> Взломать ещё раз</button></div>}
               </div>
              </div>
            <section className="core-readout" aria-label={copy('Слои защиты', 'Armor layers')}>
              <div className="core-readout-current">
                <strong>{game.won ? copy('Система вскрыта', 'System breached') : t(LAYER_NAMES[game.layer])}</strong>
                <p>{num(game.hp)} <span>/ {num(hpMax)}</span></p>
                <div className="core-health-track" role="progressbar" aria-label="Прочность текущего слоя" aria-valuemin={0} aria-valuemax={hpMax} aria-valuenow={game.hp}><i style={{ width: `${game.hp / hpMax * 100}%` }}/></div>
               </div>
               <ol className="core-layer-stack">{LAYER_NAMES.map((name, i) => {
                const done = game.won || i < game.layer
                const active = i === game.layer && !game.won
                return <li key={name} className={done ? 'is-broken' : active ? 'is-active' : ''} aria-current={active ? 'step' : undefined}>
                  <span className="core-layer-label"><svg viewBox="0 0 24 24" aria-hidden="true">{done ? <path d="M4 12L9 17L20 6"/> : <><circle cx="12" cy="12" r={10 - i * 2}/>{active && <circle cx="12" cy="12" r="2" fill="currentColor"/>}</>}</svg><span className="core-layer-full">{name}</span><span className="core-layer-compact" aria-hidden="true">{COMPACT_LAYER_NAMES[locale][i]}</span></span>
                </li>
              })}</ol>
              <div className="core-weapon-status"><span>{t('Лазер')} <strong>{num(laserDamage(game))}</strong></span><span>{t('Дроны')} <strong>{game.drones} / {LIMITS.drones}</strong></span><span>{t('Критический удар')} <strong>{critChance(game)}%</strong></span></div>
              <p className="core-hit-hint">{game.won ? copy('Сессия завершена', 'Run complete') : paused ? copy('Нажмите «Продолжить взлом»', 'Press Resume run') : copy('Нажимайте на ядро', 'Tap the reactor')}</p>
            </section>
          </div>
          <div className="core-field-footer"><div className="core-notice" role="status" aria-live="polite">{notice}</div></div>
        </section>
        <aside className="core-console" aria-label="Улучшения и статистика">
          <div className="core-rail-heading"><div><h2 id="core-upgrades-title">Улучшения</h2><p>{copy('Собрано бит на улучшения', 'Bits available for upgrades')}</p></div><div className="core-balance"><span>Биты</span><strong>{num(game.bits)}</strong></div></div>
          <section className="core-upgrades" aria-labelledby="core-upgrades-title">{upgrades.map(({ kind, title, change, detail }) => {
            const maxed = game[kind] === LIMITS[kind], cost = price(game, kind), affordable = game.bits >= cost
            const value = game[kind]
            return <article className={`core-upgrade${affordable && !paused && !game.won && !maxed ? ' is-affordable' : ''}`} key={kind} data-upgrade={kind}>
              <div className="core-upgrade-title"><h3>{title}</h3><span>{copy('Уровень', 'Level')} {num(value)} <i>/ {num(LIMITS[kind])}</i></span></div>
              <p className="core-upgrade-change">{maxed ? kind === 'laser' ? num(laserDamage(game)) : kind === 'drones' ? String(game.drones) : `${critChance(game)}%` : change}</p><p className="core-upgrade-detail">{detail}</p>
              <div className="core-upgrade-track" aria-hidden="true">{Array.from({ length: LIMITS[kind] }, (_, index) => <i key={index} className={index < value ? 'is-filled' : ''}/>)}</div>
              <button onClick={() => upgrade(kind)} disabled={maxed || !affordable || paused || game.won} aria-label={maxed ? `${title}: максимальный уровень` : `${title}: улучшить за ${num(cost)} бит`}><strong>{maxed ? 'Максимум' : `${num(cost)} бит`}</strong><span>{maxed ? '' : affordable ? copy('Купить', 'Buy') : copy('Нужно', 'Need')}</span></button>
            </article>
          })}</section>
          <details className="core-help"><summary>Как играть</summary><p>Вскройте три бронекольца, затем сердцевину. Повторите для трёх ядер. Удары и разрушенные слои приносят биты.</p><p>Лазер усиливает удары и дронов. Дроны стреляют автоматически. Крит наносит тройной урон вашим ударом.</p><p>С клавиатуры: выберите ядро клавишей Tab и нажимайте пробел.</p><p>Игра сохраняется на этом устройстве. В скрытой вкладке она встаёт на паузу. После возврата нажмите «Продолжить взлом».</p></details>
          <button className="core-restart" onClick={() => { setPaused(game.started && !game.won); persist(); dialog.current?.showModal() }}><RotateCcw size={15}/> Начать заново</button>
        </aside>
      </main>
      <dialog className="core-dialog" ref={dialog} onCancel={() => dialog.current?.close()}><h2>Сбросить взлом?</h2><p>Биты, улучшения и статистика этой сессии будут удалены.</p><div><button onClick={() => dialog.current?.close()}>Отмена</button><button className="core-primary" onClick={restart}>Сбросить прогресс</button></div></dialog>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
