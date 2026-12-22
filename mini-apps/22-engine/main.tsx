import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type MouseEvent, type TouchEvent } from 'react'
import { Preferences, useAppearance, useLocale } from '../shared/preferences'
import { useAnimation } from '../shared/experience'
import { ArrowLeft, Volume2, VolumeX, Pause, Play, Plus, Minus } from '../shared/icons'
import { EngineSimulation } from './engine'
import { EngineRenderer } from './render'
import { EngineAudio } from './audio'
import { CareerGuide, CareerPanel } from './career-view'
import { WorkPanel, type Panel } from './panels'
import type { CareerStageProgress, InputState, Language, Pair, Telemetry } from './types'
import '../shared/independent.css'
import './style.css'

const tabs: { id: Panel | 'scene'; name: Pair }[] = [
  { id: 'engines', name: ['Двигатели', 'Engines'] }, { id: 'build', name: ['Сборка', 'Build'] },
  { id: 'tuning', name: ['Тюнинг', 'Tuning'] }, { id: 'dyno', name: ['Стенд', 'Dyno'] },
  { id: 'career', name: ['Карьера', 'Career'] }, { id: 'garage', name: ['Гараж', 'Garage'] }, { id: 'shop', name: ['Мастерская', 'Workshop'] },
  { id: 'scene', name: ['Двигатель', 'Engine'] },
]
const str = (lang: Language, ru: string, en: string) => lang === 'ru' ? ru : en
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const tachAngle = (rpm: number, redline: number) => 135 + clamp(rpm / (Math.ceil((redline + 800) / 1000) * 1000), 0, 1) * 270

function useInstrumentDisplay() {
  const needle = useRef<SVGLineElement>(null)
  const rpm = useRef<HTMLElement>(null), gear = useRef<HTMLElement>(null)
  const speed = useRef<HTMLElement>(null), power = useRef<HTMLElement>(null), torque = useRef<HTMLElement>(null)
  return {
    needle, rpm, gear, speed, power, torque,
    update(state: Telemetry, redline: number) {
      const write = (element: HTMLElement | null, value: number | string) => {
        const text = String(value)
        if (element && element.textContent !== text) element.textContent = text
      }
      if (needle.current) needle.current.style.transform = `rotate(${tachAngle(state.rpm, redline)}deg)`
      write(rpm.current, Math.round(state.rpm / 10) * 10)
      write(gear.current, state.gear || 'N')
      write(speed.current, Math.round(state.speed))
      write(power.current, Math.round(state.hp))
      write(torque.current, Math.round(state.torque))
    },
  }
}

function Tachometer({ state, redline, lang, display }: { state: Telemetry; redline: number; lang: Language; display: ReturnType<typeof useInstrumentDisplay> }) {
  const max = Math.ceil((redline + 800) / 1000) * 1000
  const position = (angle: number, radius: number) => ({ x: 150 + Math.cos(angle * Math.PI / 180) * radius, y: 150 + Math.sin(angle * Math.PI / 180) * radius })
  return <div className="engine-tach" aria-label={str(lang, 'Тахометр', 'Tachometer')}>
    <div className="shift-lights" aria-hidden="true">{Array.from({ length: 13 }, (_, i) => <i key={i} data-on={state.rpm / redline > .5 + i * .037} data-color={i < 5 ? 'green' : i < 9 ? 'amber' : 'red'} />)}</div>
    <svg viewBox="0 0 300 300" aria-hidden="true">
      <circle cx="150" cy="150" r="126" className="tach-rim" />
      {Array.from({ length: 61 }, (_, i) => {
        const a = 135 + i * 4.5, p = position(a, 112), q = position(a, i % 5 === 0 ? 96 : 104)
        const rpm = i / 60 * max
        return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={rpm >= redline ? 'tach-red' : rpm <= state.rpm ? 'tach-lit' : 'tach-mark'} strokeWidth={i % 5 === 0 ? 4 : 3} />
      })}
      {Array.from({ length: Math.floor(max / 1000) + 1 }, (_, i) => {
        const p = position(135 + i * 1000 / max * 270, 82)
        return <text key={i} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" className={i * 1000 >= redline ? 'tach-red' : ''}>{i}</text>
      })}
      <line ref={display.needle} x1="150" y1="150" x2="252" y2="150" className="tach-needle" style={{ transform: `rotate(${tachAngle(state.rpm, redline)}deg)` }} strokeWidth="4" strokeLinecap="round" />
      <circle cx="150" cy="150" r="59" className="tach-hub" />
    </svg>
    <div className="tach-reading"><strong ref={display.gear}>{state.gear || 'N'}</strong><b ref={display.rpm}>{Math.round(state.rpm / 10) * 10}</b><span>{str(lang, 'об/мин', 'rpm')}</span></div>
    <span className="tach-mode">{state.automatic ? str(lang, 'Автомат', 'Automatic') : str(lang, 'Механика', 'Manual')}</span>
  </div>
}

function Meter({ label, value, unit, fraction, tone = 'cyan' }: { label: string; value: string | number; unit: string; fraction: number; tone?: string }) {
  return <div className="engine-meter" data-tone={tone}><span>{label}</span><div><b>{value}</b><small>{unit}</small></div><div className="meter-track"><i style={{ width: `${clamp(fraction * 100, 0, 100)}%` }} /></div></div>
}

function App() {
  const lang = useLocale(), appearance = useAppearance()
  const [sim] = useState(() => new EngineSimulation())
  const [, render] = useState(0)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [muted, setMuted] = useState(true), [soundError, setSoundError] = useState(false)
  const [sceneError, setSceneError] = useState(false), [retry, setRetry] = useState(0)
  const [ready, setReady] = useState(false)
  const instruments = useInstrumentDisplay()
  const canvas = useRef<HTMLCanvasElement>(null), renderer = useRef<EngineRenderer | null>(null)
  const audio = useRef<EngineAudio | null>(null), lastUpdate = useRef(0), lastSave = useRef(0)
  const activeTouchInputs = useRef(new Map<number, keyof InputState>())
  const touchShiftHandled = useRef(false), touchShiftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches)
  const noticeSeen = useRef(''), noticeTime = useRef(0)
  const refresh = () => render(n => n + 1)
  const text = (ru: string, en: string) => str(lang, ru, en)
  const money = (value: number) => `$${Math.floor(value).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')}`

  useEffect(() => {
    document.title = lang === 'ru' ? 'Engine Lab: симулятор двигателя' : 'Engine Lab: engine simulator'
  }, [lang])
  useEffect(() => {
    audio.current = new EngineAudio()
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const changed = () => { reduced.current = media.matches }
    media.addEventListener('change', changed)
    return () => { media.removeEventListener('change', changed); audio.current?.dispose(); sim.persist() }
  }, [sim])
  useEffect(() => {
    if (panel || !canvas.current) return
    try { renderer.current = new EngineRenderer(canvas.current); setSceneError(false); setReady(true) } catch { setSceneError(true) }
    return () => { renderer.current?.dispose(); renderer.current = null }
  }, [panel, retry])
  useEffect(() => {
    const release = () => { activeTouchInputs.current.clear(); sim.input.gas = false; sim.input.brake = false; sim.input.nos = false }
    const persist = () => { release(); sim.persist() }
    const visibility = () => { persist(); if (document.hidden) { sim.setPaused(true); audio.current?.setMuted(true); refresh() } }
    const key = (event: globalThis.KeyboardEvent, down: boolean) => {
      const element = event.target as HTMLElement | null
      const held = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyN: 'nos' } as const
      const input = held[event.code as keyof typeof held]
      if (input && !down) { sim.input[input] = false; refresh(); return }
      if (element?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (input) { event.preventDefault(); sim.input[input] = !sim.state.paused; if (!event.repeat) void wakeAudio(); return }
      if (!down || event.repeat) return
      if (event.code === 'Escape') { setPanel(null); release(); return }
      if (event.code === 'Space' && !element?.closest('button, a, summary')) { event.preventDefault(); void wakeAudio(); sim.start() }
      if (event.code === 'KeyE') sim.shift(1)
      if (event.code === 'KeyQ') sim.shift(-1)
      if (event.code === 'KeyP') sim.purge()
      if (event.code === 'KeyM') sim.setAutomatic(!sim.state.automatic)
       if (/^Digit[1-8]$/.test(event.code)) {
         release()
         const tab = tabs[Number(event.code.slice(-1)) - 1]
         setPanel(tab.id === 'scene' ? null : tab.id)
       }
      refresh()
    }
    const down = (e: globalThis.KeyboardEvent) => key(e, true), up = (e: globalThis.KeyboardEvent) => key(e, false)
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    window.addEventListener('blur', release); window.addEventListener('pagehide', persist)
    document.addEventListener('visibilitychange', visibility)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', release); window.removeEventListener('pagehide', persist); document.removeEventListener('visibilitychange', visibility) }
  }, [sim, muted])

  const wakeAudio = async () => {
    if (!muted && audio.current) { const ok = await audio.current.enable(); setSoundError(!ok) }
  }
  const toggleSound = async () => {
    if (!audio.current) return
    if (!muted) { audio.current.setMuted(true); setMuted(true); return }
    const ok = await audio.current.enable()
    if (ok) { audio.current.setMuted(false); setMuted(false); setSoundError(false) } else setSoundError(true)
  }
  useAnimation((dt, time) => {
    sim.step(dt)
    const performance = sim.performance
    instruments.update(sim.state, performance.redline)
    try { if (!panel && renderer.current) renderer.current.draw(sim.engine, sim.build, sim.state, performance, appearance === 'light', reduced.current) } catch { if (!sceneError) setSceneError(true) }
    audio.current?.update(sim.engine, sim.build, sim.state, performance, dt)
    if (time - lastUpdate.current > .09) { lastUpdate.current = time; refresh() }
    if (time - lastSave.current > 8) { lastSave.current = time; sim.persist() }
    const current = sim.notice ? `${sim.notice[0]}|${sim.notice[1]}` : ''
    if (current !== noticeSeen.current) { noticeSeen.current = current; noticeTime.current = time }
    if (current && time - noticeTime.current > 6) { sim.notice = null; noticeSeen.current = '' }
  })

  function hold(field: keyof InputState) {
    const pointerDown = (event: PointerEvent<HTMLButtonElement>) => { if (sim.state.paused || event.pointerType === 'touch') return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); sim.input[field] = true; void wakeAudio(); refresh() }
    const pointerUp = (event: PointerEvent<HTMLButtonElement>) => { if (event.pointerType === 'touch') return; sim.input[field] = false; refresh() }
    const touchStart = (event: TouchEvent<HTMLButtonElement>) => {
      if (sim.state.paused) return
      event.preventDefault()
      for (const touch of Array.from(event.changedTouches)) activeTouchInputs.current.set(touch.identifier, field)
      sim.input[field] = true
      void wakeAudio()
      refresh()
    }
    const touchEnd = (event: TouchEvent<HTMLButtonElement>) => {
      for (const touch of Array.from(event.changedTouches)) activeTouchInputs.current.delete(touch.identifier)
      sim.input[field] = [...activeTouchInputs.current.values()].includes(field)
      refresh()
    }
    const keyboard = (event: KeyboardEvent<HTMLButtonElement>, down: boolean) => { if (event.code !== 'Space' && event.code !== 'Enter') return; event.preventDefault(); event.stopPropagation(); sim.input[field] = down && !sim.state.paused; refresh() }
    return { onPointerDown: pointerDown, onPointerUp: pointerUp, onPointerCancel: pointerUp, onLostPointerCapture: pointerUp, onTouchStart: touchStart, onTouchEnd: touchEnd, onTouchCancel: touchEnd, onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => keyboard(event, true), onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => keyboard(event, false), onContextMenu: (event: MouseEvent) => event.preventDefault() }
  }
  const shiftGear = (direction: number) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== 'touch') return
      event.preventDefault()
      touchShiftHandled.current = true
      if (touchShiftTimer.current) clearTimeout(touchShiftTimer.current)
      touchShiftTimer.current = setTimeout(() => { touchShiftHandled.current = false; touchShiftTimer.current = null }, 500)
      sim.shift(direction)
      refresh()
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (touchShiftHandled.current || (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') {
        touchShiftHandled.current = false
        if (touchShiftTimer.current) clearTimeout(touchShiftTimer.current)
        touchShiftTimer.current = null
        return
      }
      sim.shift(direction)
      refresh()
    },
  })
  const s = sim.state, perf = sim.performance
  const selection = (value: Panel | null) => { setPanel(value); sim.input.gas = false; sim.input.brake = false; sim.input.nos = false }
  const activateTab = (id: Panel | 'scene') => selection(id === 'scene' ? null : panel === id ? null : id)
  const navigateCareer = (target: CareerStageProgress['target']) => selection(target === 'scene' ? null : target)
  const warning = s.mode === 'broken' ? text('Двигатель повреждён. Нужен ремонт.', 'Engine damaged. Repair required.') : s.knock ? text('Детонация. Снизьте наддув или угол зажигания.', 'Knock detected. Reduce boost or ignition timing.') : s.coolant > 112 || s.oil > 138 ? text('Высокая температура. Уменьшите газ.', 'High temperature. Ease off the throttle.') : ''
  const modeText = s.mode === 'cranking' ? text('Запуск…', 'Cranking…') : s.mode === 'running' ? text('Заглушить', 'Stop engine') : s.mode === 'broken' ? text('Нужен ремонт', 'Repair required') : text('Запустить двигатель', 'Start engine')
  const nextGift = [{ time: 120, cash: 2000 }, { time: 300, cash: 4000 }, { time: 600, cash: 8000 }].find(g => sim.save.stats.seconds < g.time)
  const remaining = nextGift ? Math.max(0, Math.ceil(nextGift.time - sim.save.stats.seconds)) : 0
  const upgrades = Object.entries(sim.build.parts).filter(([, part]) => part !== 'stock' && !part.endsWith('-stock')).length
  const resume = () => { sim.setPaused(false); void wakeAudio(); refresh() }
  const defaultStatus = s.mode === 'running' ? text('Двигатель работает.', 'Engine running.') : s.mode === 'cranking' ? text('Стартер вращает двигатель…', 'Starter turning…') : text('Готов к запуску. Газ: W, тормоз: S.', 'Ready. Throttle: W, brake: S.')
  return <div className="engine-app" data-mode={s.mode} data-panel={panel ?? 'scene'} data-paused={s.paused}>
    <header className="engine-header">
      <a href="/" className="engine-back" aria-label={text('В галерею', 'Back to gallery')}><ArrowLeft size={20} /></a>
      <h1>Engine Lab</h1>
      <div className="engine-wallet"><strong>{money(sim.save.cash)}</strong><span>{text('Игровой баланс', 'Game balance')}</span></div>
      <button className="engine-icon" onClick={() => void toggleSound()} aria-label={muted ? text('Включить звук', 'Enable sound') : text('Выключить звук', 'Mute sound')} title={muted ? text('Включить звук', 'Enable sound') : text('Выключить звук', 'Mute sound')} aria-pressed={!muted}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
      <button className="engine-icon" onClick={() => { if (s.paused) resume(); else { sim.setPaused(true); refresh() } }} aria-label={s.paused ? text('Продолжить', 'Resume') : text('Пауза', 'Pause')} title={s.paused ? text('Продолжить', 'Resume') : text('Пауза', 'Pause')} aria-pressed={s.paused}>{s.paused ? <Play size={19} /> : <Pause size={19} />}</button>
      <Preferences announceCurrentLocale />
    </header>
    <nav className="engine-tabs" aria-label={text('Разделы симулятора', 'Simulator sections')}>
      {tabs.map((tab, i) => <button key={tab.id} onClick={() => activateTab(tab.id)} aria-pressed={tab.id === 'scene' ? panel === null : panel === tab.id} aria-controls="engine-workspace"><span>{tab.name[lang === 'ru' ? 0 : 1]}</span><kbd>{i + 1}</kbd></button>)}
    </nav>
    <main className="engine-main">
      <div className="engine-bench">
        <section className={`engine-workspace${panel ? ' has-panel' : ''}`} id="engine-workspace" aria-label={text('Рабочая область', 'Workspace')}>
          {panel ? panel === 'career'
            ? <CareerPanel sim={sim} lang={lang} onChange={refresh} onNavigate={navigateCareer} />
            : <WorkPanel panel={panel} sim={sim} lang={lang} onChange={refresh} onClose={() => selection(null)} /> : <>
            <div className="engine-ident"><div><h2>{sim.engine.name} <small>{sim.engine.code}</small></h2><p>{sim.engine.displacement} {sim.engine.layout} <span>{perf.induction === 'na' ? text('Атмосферный', 'Naturally aspirated') : text('Турбонаддув', 'Forced induction')}</span></p></div><div className="engine-estimate"><b>≈ {Math.round(perf.hp)} <small>{text('л.с.', 'hp')}</small></b><span>{text('Расчётная мощность', 'Estimated power')}</span></div></div>
            <div className="engine-canvas-wrap" aria-busy={!ready && !sceneError}><canvas ref={canvas} role="img" aria-label={text('Анимированный разрез двигателя. Поршни, клапаны, коленвал, охлаждение и выпуск.', 'Animated engine cutaway with pistons, valves, crankshaft, cooling and exhaust.')} />
              {!ready && !sceneError && <p className="engine-loading" role="status">{text('Загрузка двигателя…', 'Loading engine…')}</p>}
              {sceneError && <div className="engine-scene-error" role="alert"><p>{text('Не удалось отрисовать двигатель.', 'Could not draw the engine.')}</p><button onClick={() => setRetry(n => n + 1)}>{text('Повторить', 'Retry')}</button></div>}
              {s.paused && <button className="engine-paused" onClick={resume}><Play size={22} />{text('Продолжить', 'Resume')}</button>}
            </div>
            <div className="engine-scene-footer"><span>{text('Деталей заменено', 'Parts upgraded')}: {upgrades}</span><span>{text('Личный стенд', 'Personal best')}: {sim.save.bestDyno[sim.engine.id] ? `${Math.round(sim.save.bestDyno[sim.engine.id])} ${text('л.с.', 'hp')}` : text('Нет замера', 'No measurement')}</span><button onClick={() => selection('build')}>{text('Открыть сборку', 'Open build')}</button></div>
          </>}
        </section>
        <aside className="engine-instruments" aria-label={text('Приборы', 'Instruments')}>
          <Tachometer state={s} redline={perf.redline} lang={lang} display={instruments} />
          <div className="engine-triplet"><div><span>{text('Скорость', 'Speed')}</span><b ref={instruments.speed}>{Math.round(s.speed)}</b><small>{text('км/ч', 'km/h')}</small></div><div><span>{text('Мощность', 'Power')}</span><b ref={instruments.power}>{Math.round(s.hp)}</b><small>{text('л.с.', 'hp')}</small></div><div><span>{text('Момент', 'Torque')}</span><b ref={instruments.torque}>{Math.round(s.torque)}</b><small>{text('Н·м', 'Nm')}</small></div></div>
          <div className="engine-health"><span>{text('Состояние', 'Health')}</span><b>{Math.round(sim.build.health)}%</b><progress max="100" value={sim.build.health} aria-label={text('Состояние двигателя', 'Engine health')} /><span className="knock-status" data-on={s.knock}>{s.knock ? text('Детонация', 'Knock') : text('Без детонации', 'No knock')}</span></div>
          <div className="engine-meters">
            <Meter label={text('Наддув', 'Boost')} value={s.boost.toFixed(2)} unit="bar" fraction={s.boost / Math.max(1, perf.boostCap)} />
            <Meter label={text('Охлаждение', 'Coolant')} value={Math.round(s.coolant)} unit="°C" fraction={(s.coolant - 20) / 110} tone={s.coolant > 112 ? 'amber' : 'cyan'} />
            <Meter label={text('Масло', 'Oil')} value={Math.round(s.oil)} unit="°C" fraction={(s.oil - 20) / 130} tone={s.oil > 138 ? 'amber' : 'cyan'} />
            <Meter label="EGT" value={Math.round(s.egt)} unit="°C" fraction={s.egt / 1100} tone={s.egt > 950 ? 'red' : 'cyan'} />
            <Meter label="AFR" value={s.afr > 0 ? s.afr.toFixed(1) : '···'} unit=":1" fraction={s.afr / 20} />
            <Meter label={text('Давление масла', 'Oil pressure')} value={s.oilPressure.toFixed(1)} unit="bar" fraction={s.oilPressure / 6} />
          </div>
        </aside>
      </div>
      <div className="engine-feedback"><span aria-live="polite" role="status" data-warning={Boolean(warning && (!sim.notice || sim.notice[0] === warning))}>{sim.notice ? sim.notice[lang === 'ru' ? 0 : 1] : warning || defaultStatus}</span>{s.dyno && <b>{text('Стенд', 'Dyno')} {Math.round(s.dynoProgress * 100)}%</b>}{s.run && <b>{s.run} {s.runTime.toFixed(2)} s</b>}</div>
      <CareerGuide sim={sim} lang={lang} onChange={refresh} onNavigate={navigateCareer} />
      <section className="engine-controls" aria-label={text('Управление двигателем', 'Engine controls')}>
        <div className="engine-shifter"><button {...shiftGear(1)} disabled={s.dyno || s.paused} aria-label={text('Повысить передачу', 'Shift up')}><Plus size={20} /><kbd>E</kbd></button><button {...shiftGear(-1)} disabled={s.dyno || s.paused} aria-label={text('Понизить передачу', 'Shift down')}><Minus size={20} /><kbd>Q</kbd></button></div>
        <button className="engine-pedal brake" {...hold('brake')} aria-pressed={sim.input.brake} disabled={s.dyno || s.paused}><span>{text('Держите тормоз', 'Hold brake')}</span><i aria-hidden="true" /><kbd>S</kbd></button>
        <button className="engine-pedal gas" {...hold('gas')} aria-pressed={sim.input.gas} disabled={s.dyno || s.paused}><span>{text('Удерживайте газ', 'Hold throttle')}</span><i aria-hidden="true" /><kbd>W</kbd></button>
        <button className="engine-nos" {...hold('nos')} aria-pressed={s.nosActive} disabled={s.dyno || s.paused || sim.build.nos <= 0}><strong>NOS</strong><span>{Math.round(sim.build.nos)}%</span><progress max="100" value={sim.build.nos} aria-label={text('Запас закиси азота', 'Nitrous remaining')} /><kbd>N</kbd></button>
        <div className="engine-start-group"><button className="engine-start" onClick={() => { void wakeAudio(); sim.start(); refresh() }} data-running={s.mode === 'running'} disabled={s.mode === 'cranking' || s.mode === 'broken' || s.dyno || s.paused}>{modeText}<kbd>Space</kbd></button><div className="engine-transmission" role="group" aria-label={text('Трансмиссия', 'Transmission')}><button onClick={() => { sim.setAutomatic(true); refresh() }} aria-pressed={s.automatic} disabled={s.dyno}>{text('Автомат', 'Automatic')}</button><button onClick={() => { sim.setAutomatic(false); refresh() }} aria-pressed={!s.automatic} disabled={s.dyno}>{text('Механика', 'Manual')}</button></div></div>
        <div className="engine-aux"><button className="engine-dyno-button" disabled={s.dyno || s.paused || s.cooldown > 0} onClick={() => { void wakeAudio(); sim.startDyno(); setPanel('dyno'); refresh() }}>{s.cooldown > 0 ? `${text('Стенд через', 'Dyno in')} ${Math.ceil(s.cooldown)} s` : text('Замер мощности', 'Run dyno')}</button><div><button onClick={() => { sim.setAutoRev(!s.autoRev); refresh() }} aria-pressed={s.autoRev} disabled={s.dyno || s.paused}>{text('Автогаз', 'Auto rev')}</button><button onClick={() => { sim.setLaunch(!s.launch); refresh() }} aria-pressed={s.launch} disabled={s.dyno}>{text('Лаунч', '2-step')}</button><button onClick={() => { sim.purge(); refresh() }} disabled={s.paused || s.dyno}>{text('Продувка', 'Purge')}</button></div></div>
      </section>
       <footer className="engine-footer"><details><summary>{text('Клавиши и управление', 'Keys and controls')}</summary><p>{text('Цифры 1–8 открывают разделы. Удерживайте W для газа, S для тормоза, N для NOS. Q/E переключают передачи в ручном режиме, M меняет режим коробки, P включает продувку, пробел запускает и глушит мотор. Для лаунча удерживайте газ и тормоз, затем отпустите тормоз. Кнопки на экране работают удержанием.', 'Keys 1–8 open sections. Hold W for throttle, S for brake, N for NOS. Q/E shift in manual mode, M changes transmission mode, P purges, Space starts or stops the engine. For launch control, hold throttle and brake, then release the brake. On-screen pedals respond while held.')}</p></details><span>{nextGift ? `${text('Подарок', 'Gift')} ${money(nextGift.cash)} · ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : text('Награды за время получены', 'Playtime rewards collected')}</span><span>{text('Прогресс в этом браузере', 'Progress in this browser')}</span></footer>
      {(sim.storageError || soundError) && <p className="engine-error" role="alert">{sim.storageError ? text('Не удалось сохранить прогресс. Разрешите хранилище браузера.', 'Progress could not be saved. Allow browser storage.') : text('Звук недоступен. Нажмите кнопку звука ещё раз.', 'Audio unavailable. Press the sound button to retry.')}</p>}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
