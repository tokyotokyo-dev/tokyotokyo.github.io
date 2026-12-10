/** @jsxImportSource ../shared/localized */
import { StrictMode, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useLocale, formatNumber } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { ArrowLeftRight, ArrowUpRight, Pause, Play, RotateCcw } from '../shared/icons'
import { AppHeader, haptic, readLocal, useAnimation, writeLocal } from '../shared/experience'
import { EMPTY_INPUT, FIXED_STEP, LEVELS, angleDifference, betterRecord, clamp, createGame, forward, parkingAssessment, stepGame, switchGear, validateRecords, type Game, type Mode, type RecordEntry } from './engine'
import { createEffects, drawScene, speedKmh, updateEffects, type Effects } from './render'
import '../shared/independent.css'
import './style.css'

const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
const points = (score: number) => formatNumber(Math.floor(score))
const storageKey = 'night-drive:v1'
const controlCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyR', 'KeyP', 'Escape'])
type Pedal = 'throttle' | 'brake' | 'handbrake'
const snapshot = (game: Game) => ({ speed: speedKmh(game), forward: game.car.vx * Math.sin(game.car.angle) - game.car.vy * Math.cos(game.car.angle), x: game.car.x, y: game.car.y, angle: game.car.angle, steering: game.car.steering, gear: game.car.gear, collisions: game.collisions, score: game.score, combo: game.combo, elapsed: game.elapsed, drifting: game.drifting, accuracy: game.accuracy, parkedFor: game.parkedFor, status: game.status, nextGate: game.nextGate })

function WheelArt() {
  return <svg viewBox="0 0 140 140" fill="none" aria-hidden="true">
    <circle cx="70" cy="70" r="57" stroke="#343b3c" strokeWidth="16" />
    <path d="M17 48A57 57 0 0 1 123 48" stroke="#65716e" strokeWidth="2" />
    <path d="M18 58L53 74M122 58L87 74M70 93V125" stroke="#5c6966" strokeWidth="13" />
    <path d="M20 58L53 74M120 58L87 74M70 94V123" stroke="#7b8d86" strokeWidth="2" />
    <circle cx="70" cy="74" r="21" fill="#303b38" stroke="#9eafa5" strokeWidth="1.5" />
    <path d="M62 77L70 67L78 77" stroke="#bfe7d3" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M68 11H72V20H68Z" fill="#c6e9d7" />
    <path d="M17 77L20 85M123 77L120 85" stroke="#82948b" strokeWidth="2" />
  </svg>
}

function NightDrive() {
  useLocale()
  const game = useRef<Game>(createGame('quay'))
  const canvas = useRef<HTMLCanvasElement>(null)
  const effects = useRef<Effects | null>(null)
  const keys = useRef(new Set<string>())
  const holds = useRef<Record<Pedal, Set<number>>>({ throttle: new Set(), brake: new Set(), handbrake: new Set() })
  const captures = useRef(new Map<number, HTMLButtonElement>())
  const wheel = useRef<HTMLButtonElement>(null)
  const wheelArt = useRef<HTMLSpanElement>(null)
  const wheelValue = useRef(0), wheelVelocity = useRef(0)
  const wheelPointer = useRef<{ id: number; angle: number } | null>(null)
  const accumulator = useRef(0), hudClock = useRef(0), recorded = useRef(false)
  const pausedRef = useRef(false)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [paused, setPaused] = useState(false)
  const [mode, setMode] = useState<Mode>('parking')
  const [levelId, setLevelId] = useState('quay')
  const [hud, setHud] = useState(() => snapshot(game.current))
  const [records, setRecords] = useState(() => validateRecords(readLocal<unknown>(storageKey, null)))
  const recordsRef = useRef(records)
  const [newBest, setNewBest] = useState(false)
  const [feedback, setFeedback] = useState('')
  const level = LEVELS.find(item => item.id === levelId) ?? LEVELS[0]
  const best = records[level.id]

  function clearControls() {
    keys.current.clear()
    for (const set of Object.values(holds.current)) set.clear()
    wheelPointer.current = null; wheelVelocity.current = 0; wheelValue.current = 0
    const activeCaptures = [...captures.current]
    captures.current.clear()
    for (const [id, element] of activeCaptures) if (element.hasPointerCapture(id)) element.releasePointerCapture(id)
    document.querySelectorAll<HTMLElement>('[data-control]').forEach(element => {
      element.dataset.held = 'false'
    })
    if (wheelArt.current) wheelArt.current.style.transform = 'rotate(0deg)'
  }
  function pause(value: boolean) {
    clearControls(); accumulator.current = 0
    pausedRef.current = value; setPaused(value); setHud(snapshot(game.current))
  }
  function chooseLevel(id: string) {
    const next = LEVELS.find(item => item.id === id)
    if (!next) return
    clearControls(); accumulator.current = 0; hudClock.current = 0
    game.current = createGame(id); effects.current = createEffects(); recorded.current = false
    pausedRef.current = false; setPaused(false); setNewBest(false); setFeedback('')
    setMode(next.mode); setLevelId(id); setHud(snapshot(game.current)); haptic('light')
    if (canvas.current) drawScene(canvas.current, game.current, effects.current)
  }
  function gear() {
    if (pausedRef.current) return
    if (switchGear(game.current)) { setFeedback(''); haptic('light'); setHud(snapshot(game.current)) }
    else {
      setFeedback('Сначала остановитесь')
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
      feedbackTimer.current = setTimeout(() => setFeedback(''), 1800)
    }
  }

  useEffect(() => {
    effects.current = createEffects()
    const editable = (target: EventTarget | null) => target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)
    const down = (event: KeyboardEvent) => {
      if (editable(event.target) || event.altKey || event.ctrlKey || event.metaKey || !controlCodes.has(event.code)) return
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      if (event.code === 'KeyP' || event.code === 'Escape') { if (!event.repeat && game.current.status !== 'complete') pause(!pausedRef.current); return }
      if (event.code === 'KeyR') { if (!event.repeat && game.current.level.mode === 'parking') gear(); return }
      if (!pausedRef.current && game.current.status !== 'complete') keys.current.add(event.code)
    }
    const up = (event: KeyboardEvent) => {
      keys.current.delete(event.code)
      if (!editable(event.target) && controlCodes.has(event.code) && !(event.code === 'Space' && event.target instanceof HTMLButtonElement)) event.preventDefault()
    }
    const hidden = () => { if (document.hidden && game.current.status !== 'complete') pause(true) }
    const blur = () => { if (game.current.status !== 'complete') pause(true); else clearControls() }
    const resize = () => { if (canvas.current && effects.current) drawScene(canvas.current, game.current, effects.current) }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const reduce = () => { if (effects.current) { effects.current.reduced = reduced.matches; effects.current.smoke = [] } }
    const observer = new ResizeObserver(resize)
    if (canvas.current) observer.observe(canvas.current)
    document.addEventListener('keydown', down); document.addEventListener('keyup', up)
    document.addEventListener('visibilitychange', hidden); window.addEventListener('blur', blur)
    reduced.addEventListener('change', reduce)
    return () => {
      document.removeEventListener('keydown', down); document.removeEventListener('keyup', up)
      document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', blur)
      reduced.removeEventListener('change', reduce); observer.disconnect(); clearControls()
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    }
    // Listeners only access stable refs and React setters; they are removed on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useAnimation(dt => {
    if (!canvas.current || !effects.current) return
    const current = game.current
    const active = !pausedRef.current && current.status !== 'complete'
    const pressed = (...codes: string[]) => codes.some(code => keys.current.has(code))
    const keySteer = Number(pressed('KeyD', 'ArrowRight')) - Number(pressed('KeyA', 'ArrowLeft'))
    if (!wheelPointer.current && active) {
      if (keySteer) { wheelValue.current = keySteer; wheelVelocity.current = 0 }
      else {
        // A damped spring returns the released wheel. Direct pointer tracking never goes through it.
        const step = Math.min(dt, .025)
        wheelVelocity.current += (-95 * wheelValue.current - 18 * wheelVelocity.current) * step
        wheelValue.current += wheelVelocity.current * step
        if (Math.abs(wheelValue.current) < .001 && Math.abs(wheelVelocity.current) < .01) { wheelValue.current = 0; wheelVelocity.current = 0 }
      }
    }
    if (wheelArt.current) wheelArt.current.style.transform = `rotate(${wheelValue.current * 125}deg)`
    const input = active ? {
      throttle: Number(pressed('KeyW', 'ArrowUp') || holds.current.throttle.size > 0),
      brake: Number(pressed('KeyS', 'ArrowDown') || holds.current.brake.size > 0 || (current.level.mode === 'parking' && pressed('Space'))),
      steer: wheelValue.current,
      handbrake: pressed('Space') || holds.current.handbrake.size > 0,
    } : EMPTY_INPUT
    if (active) {
      accumulator.current = Math.min(accumulator.current + dt, .1)
      while (accumulator.current >= FIXED_STEP) { stepGame(current, input, FIXED_STEP); accumulator.current -= FIXED_STEP }
      updateEffects(effects.current, current, dt)
    }
    drawScene(canvas.current, current, effects.current, input.brake > 0 || input.handbrake)
    if (current.status === 'complete' && !recorded.current) {
      recorded.current = true; clearControls(); haptic('medium')
      const entry: RecordEntry = { mode: current.level.mode, seconds: current.elapsed, score: Math.floor(current.score), collisions: current.collisions, accuracy: current.accuracy }
      if (betterRecord(entry, recordsRef.current[current.level.id])) {
        const next = { ...recordsRef.current, [current.level.id]: entry }
        recordsRef.current = next; setRecords(next); writeLocal(storageKey, { version: 1, levels: next }); setNewBest(true)
      }
      setHud(snapshot(current))
    }
    hudClock.current += dt
    if (hudClock.current > .08) { hudClock.current = 0; setHud(snapshot(current)) }
  })

  function holdStart(event: ReactPointerEvent<HTMLButtonElement>, pedal: Pedal) {
    if (pausedRef.current || game.current.status === 'complete' || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); captures.current.set(event.pointerId, event.currentTarget)
    holds.current[pedal].add(event.pointerId); event.currentTarget.dataset.held = 'true'; haptic('soft')
  }
  function holdEnd(event: ReactPointerEvent<HTMLButtonElement>, pedal: Pedal) {
    holds.current[pedal].delete(event.pointerId)
    captures.current.delete(event.pointerId)
    event.currentTarget.dataset.held = String(holds.current[pedal].size > 0)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  function wheelAngle(event: ReactPointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2)
  }
  function wheelDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelPointer.current || pausedRef.current || game.current.status === 'complete' || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); captures.current.set(event.pointerId, event.currentTarget)
    wheelPointer.current = { id: event.pointerId, angle: wheelAngle(event) }; wheelVelocity.current = 0
    event.currentTarget.dataset.held = 'true'
  }
  function wheelMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const pointer = wheelPointer.current
    if (!pointer || pointer.id !== event.pointerId) return
    const angle = wheelAngle(event), delta = angleDifference(angle, pointer.angle)
    wheelValue.current = clamp(wheelValue.current + delta / (Math.PI * .69), -1, 1)
    pointer.angle = angle
    if (wheelArt.current) wheelArt.current.style.transform = `rotate(${wheelValue.current * 125}deg)`
  }
  function wheelUp(event: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelPointer.current?.id !== event.pointerId) return
    wheelPointer.current = null; event.currentTarget.dataset.held = 'false'
    captures.current.delete(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const pedalProps = (pedal: Pedal) => ({
    'data-control': pedal, onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => holdStart(event, pedal),
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => holdEnd(event, pedal), onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => holdEnd(event, pedal),
    onLostPointerCapture: (event: ReactPointerEvent<HTMLButtonElement>) => holdEnd(event, pedal),
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  })
  const target = level.target ? parkingAssessment(game.current.car, level.target, game.current.reverseDistance) : null
  const targetMessage = target?.inside ? !target.aligned ? 'Выровняйте машину' : !target.stopped ? 'Удерживайте тормоз' : !target.reversed ? 'Въезжайте задним ходом' : 'Удерживайте позицию…' : level.target?.reverse ? 'Въезд задним ходом · R' : 'Въедьте в бокс P'
  const nextLevel = LEVELS[(LEVELS.findIndex(item => item.id === levelId) + 1) % LEVELS.length]

  return <main className="night-drive" data-mode={mode} data-level={levelId} data-speed={hud.speed.toFixed(2)} data-forward-speed={hud.forward.toFixed(3)} data-collisions={hud.collisions} data-score={Math.floor(hud.score)} data-state={paused ? 'paused' : hud.status} data-gear={hud.gear === 1 ? 'D' : 'R'} data-x={hud.x.toFixed(4)} data-y={hud.y.toFixed(4)} data-angle={hud.angle.toFixed(4)} data-steering={hud.steering.toFixed(4)} data-elapsed={hud.elapsed.toFixed(3)}>
    <AppHeader title="Night Drive" />

    <nav className="mode-switch" aria-label="Режим вождения">
      <button data-mode-button="parking" aria-pressed={mode === 'parking'} onClick={() => chooseLevel(LEVELS.find(item => item.mode === 'parking')!.id)}>Парковка</button>
      <button data-mode-button="drift" aria-pressed={mode === 'drift'} onClick={() => chooseLevel(LEVELS.find(item => item.mode === 'drift')!.id)}>Дрифт</button>
      <div className="task-line"><label htmlFor="level-select">{mode === 'parking' ? 'Задание' : 'Трасса'}</label><select id="level-select" aria-label={mode === 'parking' ? 'Выбрать задание' : 'Выбрать трассу'} value={levelId} onChange={event => chooseLevel(event.target.value)}>{LEVELS.filter(item => item.mode === mode).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></div>
      <div className="drive-actions">
        <button className="icon-button" data-action="pause" aria-label={paused ? 'Продолжить' : 'Пауза'} title={paused ? 'Продолжить · P' : 'Пауза · P'} onClick={() => pause(!pausedRef.current)}>{paused ? <Play size={19} /> : <Pause size={19} />}</button>
        <button className="icon-button" data-action="restart" aria-label="Начать заново" title="Начать заново" onClick={() => chooseLevel(levelId)}><RotateCcw size={19} /></button>
      </div>
    </nav>

    <div className="drive-layout">
      <section className="track-column" aria-label="Площадка">
        <div className="arena">
          <canvas ref={canvas} tabIndex={0} aria-label={`Игровое поле: ${level.name}. Управление WASD или стрелками, пробел: ${mode === 'parking' ? 'тормоз' : 'ручник'}.`} />
          <div className="instruments" aria-hidden="true"><div className="speed-readout"><strong>{Math.round(hud.speed).toString().padStart(2, '0')}</strong><span>км/ч</span><b>{hud.gear === 1 ? 'D' : 'R'}</b></div><div className="time-readout"><span>{mode === 'drift' ? 'Осталось' : 'Время'}</span><strong>{formatTime(mode === 'drift' ? Math.max(0, 45 - hud.elapsed) : hud.elapsed)}</strong></div></div>
          <div className="arena-bottom" aria-hidden="true"><span>Удары <b>{hud.collisions}</b></span>{mode === 'parking' ? <span>Точность <b>{hud.accuracy}%</b></span> : <span className={hud.drifting ? 'is-drifting' : ''}>{hud.drifting ? `Занос ×${hud.combo.toFixed(1)}` : 'Очки'} <b>{points(hud.score)}</b></span>}</div>
          {hud.status !== 'complete' && paused && <div className="arena-overlay"><div className="attempt-message"><h2>Пауза</h2><button className="primary-button" data-action="resume" onClick={() => pause(false)}><Play size={16} />Продолжить</button></div></div>}
          {hud.status === 'complete' && <div className="arena-overlay"><div className="attempt-message result-message" role="status"><span className="result-mark">{mode === 'parking' ? 'P' : <ArrowUpRight size={25} />}</span><h2>{mode === 'parking' ? 'Припарковано' : 'Заезд завершён'}</h2><p>{mode === 'parking' ? `${hud.accuracy}% точности · ${formatTime(hud.elapsed)} · удары: ${hud.collisions}` : `${points(hud.score)} очков · удары: ${hud.collisions}`}</p>{newBest && <span className="record-notice">Ваш лучший результат</span>}<button className="primary-button" data-action="retry" onClick={() => chooseLevel(levelId)}><RotateCcw size={16} />Ещё попытка</button><button className="text-button" data-action="next-level" onClick={() => chooseLevel(nextLevel.id)}>Далее: {nextLevel.name} <ArrowUpRight size={15} /></button></div></div>}
        </div>
        <div className="track-status" role="status" aria-live="polite">{feedback || (hud.status === 'complete' ? 'Попытка завершена' : paused ? 'Нажмите «Продолжить»' : mode === 'parking' ? targetMessage : `${Math.min(hud.nextGate, 4)} / 4 участков · по ходу стрелок`)}</div>
      </section>

      <aside className="cockpit" aria-label="Управление машиной">
        <div className="driving-controls">
          <div className="wheel-column"><button ref={wheel} className="steering-wheel" data-control="steering" aria-label="Руль. Тяните по кругу или используйте стрелки влево и вправо" onPointerDown={wheelDown} onPointerMove={wheelMove} onPointerUp={wheelUp} onPointerCancel={wheelUp} onLostPointerCapture={wheelUp} onContextMenu={event => event.preventDefault()}><span ref={wheelArt}><WheelArt /></span></button><span className="control-caption">Руль · тяните</span></div>
          <div className="pedal-column">
            {mode === 'parking' ? <button className="gear-button" data-action="gear" aria-label="Переключить передачу D / R" onClick={gear}><strong>{hud.gear === 1 ? 'D' : 'R'}</strong><span>{hud.gear === 1 ? 'Вперёд' : 'Назад'}</span><span className="gear-other">{hud.gear === 1 ? 'R' : 'D'}<ArrowLeftRight size={13} /></span></button> : <button className="handbrake-button" {...pedalProps('handbrake')}><span className="handbrake-symbol">P</span>Ручник</button>}
            <div className="pedals"><button className="pedal brake-pedal" aria-label="Тормоз: удерживать" {...pedalProps('brake')}><span className="pedal-grip" aria-hidden="true" /><span>Тормоз</span></button><button className="pedal gas-pedal" aria-label="Газ: удерживать" {...pedalProps('throttle')}><span className="pedal-grip" aria-hidden="true" /><span>Газ</span></button></div>
          </div>
        </div>
        <div className="drive-notes"><div className="task-copy"><p>{level.description}</p></div>
        {best && <div className="best-result"><span>Личный рекорд</span><strong>{best.mode === 'parking' ? `${best.accuracy}% · ${formatTime(best.seconds)}` : `${points(best.score)} очков`}</strong>{best.mode === 'parking' && <small>Удары: {best.collisions}</small>}</div>}
        <details className="driving-help"><summary>Как управлять</summary><p>{level.tip}</p><dl><div><dt>W / ↑</dt><dd>Газ</dd></div><div><dt>S / ↓</dt><dd>Тормоз</dd></div><div><dt>A D / ← →</dt><dd>Руль</dd></div><div><dt>Пробел</dt><dd>{mode === 'drift' ? 'Ручник' : 'Тормоз'}</dd></div>{mode === 'parking' && <div><dt>R</dt><dd>Передача D / R</dd></div>}<div><dt>P / Esc</dt><dd>Пауза</dd></div></dl><p>На телефоне удерживайте педаль правой рукой и поворачивайте руль левой.</p>{mode === 'parking' && <p>Машина должна целиком поместиться в зоне, выровняться и простоять 0,85 секунды. Рекорд: меньше ударов, выше точность, меньше время.</p>}{mode === 'drift' && <p>Очки: скорость от 12 км/ч, угол заноса 12–65°, движение по трассе. Удар сбрасывает множитель. Финиш: полный круг или 45 секунд.</p>}</details></div>
      </aside>
    </div>
    <output className="sr-only" aria-live="off">Скорость {Math.round(hud.speed)} километров в час. Передача {hud.gear === 1 ? 'D' : 'R'}. Удары {hud.collisions}. {mode === 'drift' ? `Очки ${Math.floor(hud.score)}` : `Точность ${hud.accuracy} процентов`}.</output>
  </main>
}

createRoot(document.getElementById('root')!).render(<StrictMode><NightDrive /></StrictMode>)
