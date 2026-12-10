/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Flame, Link, Pause, Play, Plus, RotateCcw, Settings2, Shuffle, Volume2, VolumeX, X } from '../shared/icons'
import { AppHeader, haptic, readLocal, useAnimation, writeLocal } from '../shared/experience'
import { DIRECTIONS, SIZES, distances, encodeCode, generateMaze, indexOf, isOpen, move, parseCode, type Branches, type Direction, type Maze, type Point, type Settings, type Size } from './engine'
import { MazeAudio } from './audio'
import { renderScene, type Mark } from './render'
import '../shared/independent.css'
import './style.css'

type State = 'ready' | 'playing' | 'paused' | 'won'
type Attempt = { settings: Settings; maze: Maze; player: Point; facing: Direction; marks: Mark[]; elapsed: number; steps: number; state: State }
type Saved = { code: string; player: Point; facing: Direction; marks: Mark[]; elapsed: number; steps: number; won: boolean }
const preview = new URLSearchParams(location.search).has('preview')
const initialSettings: Settings = { seed: 6057, size: 'small', branches: 'normal' }
const branchNames: Record<Branches, string> = { low: 'Редкие', normal: 'Обычные', high: 'Частые' }
const directionNames: Record<Direction, string> = { up: 'Вверх', right: 'Вправо', down: 'Вниз', left: 'Влево' }
const icons = { up: ArrowUp, right: ArrowRight, down: ArrowDown, left: ArrowLeft }
const keyDirections: Record<string, Direction> = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left', w: 'up', d: 'right', s: 'down', a: 'left', ц: 'up', в: 'right', ы: 'down', ф: 'left' }
const clock = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
const plural = (n: number, words: [string, string, string]) => n % 100 >= 11 && n % 100 <= 14 ? words[2] : n % 10 === 1 ? words[0] : n % 10 >= 2 && n % 10 <= 4 ? words[1] : words[2]
const stepWord = (n: number) => plural(n, ['шаг', 'шага', 'шагов'])
const markWord = (n: number) => plural(n, ['метка', 'метки', 'меток'])
function newAttempt(settings: Settings): Attempt {
  const maze = generateMaze(settings)
  return { settings, maze, player: { ...maze.start }, facing: 'up', marks: [], elapsed: 0, steps: 0, state: 'ready' }
}
function loadAttempt(): Attempt {
  const shared = parseCode(location.hash)
  const fallback = newAttempt(shared ?? initialSettings)
  if (preview) return fallback
  const saved = readLocal<Saved | null>('maze-attempt-v1', null)
  if (!saved || typeof saved !== 'object' || typeof saved.code !== 'string' || !parseCode(saved.code) || (shared && saved.code !== encodeCode(shared))) return fallback
  const attempt = newAttempt(parseCode(saved.code)!)
  if (!saved.player || !Number.isInteger(saved.player.x) || !Number.isInteger(saved.player.y) || !isOpen(attempt.maze, saved.player.x, saved.player.y)) return fallback
  if (!Number.isFinite(saved.elapsed) || saved.elapsed < 0 || saved.elapsed > 2678400 || !Number.isSafeInteger(saved.steps) || saved.steps < 0 || saved.steps > 1e7) return fallback
  if (!Array.isArray(saved.marks) || saved.marks.length > attempt.maze.walls.length) return fallback
  const marks = saved.marks.filter((m): m is Mark => Boolean(m && Number.isInteger(m.x) && Number.isInteger(m.y) && isOpen(attempt.maze, m.x, m.y) && ['arrow', 'cross'].includes(m.type) && Object.hasOwn(DIRECTIONS, m.direction)))
  const won = Boolean(saved.won && saved.player.x === attempt.maze.exit.x && saved.player.y === attempt.maze.exit.y)
  return { ...attempt, player: saved.player, elapsed: saved.elapsed, steps: saved.steps, marks, facing: Object.hasOwn(DIRECTIONS, saved.facing) ? saved.facing : 'up', state: won ? 'won' : saved.steps > 0 || marks.length ? 'paused' : 'ready' }
}
function save(attempt: Attempt) {
  if (preview) return
  writeLocal('maze-attempt-v1', { code: encodeCode(attempt.settings), player: attempt.player, facing: attempt.facing, marks: attempt.marks, elapsed: attempt.elapsed, steps: attempt.steps, won: attempt.state === 'won' } satisfies Saved)
}

function App() {
  const locale = useLocale()
  const sizeNames: Record<Size, string> = { small: locale === 'en' ? 'Small' : 'Малый', medium: 'Средний', large: 'Большой' }
  const labels = locale === 'en' ? {
    removeMark: 'Remove marker', canvas: 'Maze. Move with WASD or arrows. Space places a marker. Escape pauses.',
    markTip: 'Repeat to remove', startTip: 'Find the exit. Leave markers at junctions.', result: 'Result',
    movement: 'Movement', markers: 'Markers', markerHint: 'Leave a sign at a junction.',
    visibilityHint: 'Walls block the lantern. Markers appear only in visible passages.',
  } : {
    removeMark: 'Убрать метку', canvas: 'Лабиринт. Движение: WASD или стрелки. Пробел ставит метку. Escape ставит на паузу.',
    markTip: 'Повтор убирает', startTip: 'Найдите выход. Оставляйте метки на развилках.', result: 'Результат',
    movement: 'Движение', markers: 'Метки', markerHint: 'Оставляйте знаки на развилках.',
    visibilityHint: 'Стены задерживают свет фонаря. Метки видны только в освещённых проходах.',
  }
  const [attempt, setAttempt] = useState(loadAttempt)
  const live = useRef(attempt)
  const [markType, setMarkType] = useState<'arrow' | 'cross'>('arrow')
  const markTypeRef = useRef(markType); markTypeRef.current = markType
  const [sound, setSound] = useState(false)
  const soundRef = useRef(sound); soundRef.current = sound
  const [guidance, setGuidance] = useState(true)
  const guidanceRef = useRef(guidance); guidanceRef.current = guidance
  const [audioState, setAudioState] = useState('off')
  const audio = useRef(new MazeAudio())
  const [notice, setNotice] = useState('')
  const [draftSize, setDraftSize] = useState<Size>(attempt.settings.size)
  const [draftBranches, setDraftBranches] = useState<Branches>(attempt.settings.branches)
  const [codeInput, setCodeInput] = useState('')
  const [codeError, setCodeError] = useState('')
  const [stick, setStick] = useState({ x: 0, y: 0 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const settingsDetails = useRef<HTMLDetailsElement>(null)
  const codeDetails = useRef<HTMLDetailsElement>(null)
  const pressed = useRef(new Set<Direction>())
  const hold = useRef(0)
  const clockTick = useRef(0)
  const padPointer = useRef<number | null>(null)
  const padDirection = useRef<Direction | null>(null)
  const exitDistances = useRef({ maze: attempt.maze, values: distances(attempt.maze, attempt.maze.exit) })
  const reduced = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  function commit(next: Attempt) { live.current = next; setAttempt(next) }
  function silence() { audio.current.suspend(); setAudioState(audio.current.state) }
  function clearInput() { pressed.current.clear(); padDirection.current = null; padPointer.current = null; hold.current = 0; setStick({ x: 0, y: 0 }) }
  function pause() {
    clearInput()
    if (live.current.state === 'playing') { const next = { ...live.current, state: 'paused' as const }; commit(next); save(next) }
    silence()
  }
  async function start() {
    if (live.current.state === 'won') return
    settingsDetails.current?.removeAttribute('open'); codeDetails.current?.removeAttribute('open')
    clearInput(); commit({ ...live.current, state: 'playing' }); setNotice('')
    canvas.current?.focus({ preventScroll: true })
    if (soundRef.current) {
      const ok = await audio.current.unlock()
      if (!ok) { setSound(false); setNotice('Звук недоступен. Можно продолжать без него.') }
      if (document.hidden || live.current.state !== 'playing') audio.current.suspend()
      setAudioState(audio.current.state)
    }
  }
  function step(direction: Direction) {
    const prev = live.current
    if (prev.state !== 'playing') return
    const player = move(prev.maze, prev.player, direction)
    if (player === prev.player) { if (prev.facing !== direction) commit({ ...prev, facing: direction }); return }
    const won = player.x === prev.maze.exit.x && player.y === prev.maze.exit.y
    const next: Attempt = { ...prev, player, facing: direction, steps: prev.steps + 1, state: won ? 'won' : 'playing' }
    commit(next); save(next)
    if (soundRef.current) audio.current.step()
    if (won) { clearInput(); silence(); haptic('medium'); setNotice('Выход найден. На карте показан кратчайший путь.') }
  }
  function placeMark() {
    const prev = live.current
    if (prev.state !== 'playing') return
    const existing = prev.marks.find(m => m.x === prev.player.x && m.y === prev.player.y)
    const marks = prev.marks.filter(m => m.x !== prev.player.x || m.y !== prev.player.y)
    const remove = existing?.type === markTypeRef.current && (existing.type === 'cross' || existing.direction === prev.facing)
    if (!remove) marks.push({ ...prev.player, type: markTypeRef.current, direction: prev.facing })
    const next = { ...prev, marks }; commit(next); save(next); haptic('light')
    setNotice(remove ? 'Метка убрана.' : markTypeRef.current === 'cross' ? 'Крест оставлен.' : `arrow:${prev.facing}`)
  }
  function replace(settings: Settings) {
    pause(); const next = newAttempt(settings); commit(next); save(next)
    setDraftSize(settings.size); setDraftBranches(settings.branches); setNotice(''); setCodeError('')
    const url = new URL(location.href); url.hash = `maze=${encodeCode(settings)}`
    history.replaceState(null, '', url)
    settingsDetails.current?.removeAttribute('open'); codeDetails.current?.removeAttribute('open')
  }
  function randomSettings(): Settings {
    const values = new Uint32Array(1); crypto.getRandomValues(values)
    return { seed: values[0], size: draftSize, branches: draftBranches }
  }
  async function toggleSound() {
    if (sound) { setSound(false); soundRef.current = false; silence(); return }
    const ok = await audio.current.unlock()
    if (!ok) { setNotice('Браузер не разрешил звук. Игра доступна без него.'); return }
    setSound(true); soundRef.current = true
    if (live.current.state !== 'playing') audio.current.suspend()
    setAudioState(audio.current.state)
  }
  async function copy(kind: 'code' | 'link') {
    const code = encodeCode(live.current.settings), url = new URL(location.href)
    url.hash = `maze=${code}`; url.searchParams.delete('preview'); url.searchParams.delete('name')
    try { await navigator.clipboard.writeText(kind === 'code' ? code : url.href); setNotice(kind === 'code' ? 'Код скопирован.' : 'Ссылка скопирована.') }
    catch { setCodeInput(kind === 'code' ? code : url.href); setNotice('Копирование недоступно. Выделите текст в поле кода.'); codeDetails.current?.setAttribute('open', '') }
  }
  const actions = useRef({ step, pause, start, placeMark, replace }); actions.current = { step, pause, start, placeMark, replace }

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => { reduced.current = media.matches }
    media.addEventListener('change', change)
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const panel = [settingsDetails.current, codeDetails.current].find(details => details?.open)
        if (panel) { event.preventDefault(); panel.removeAttribute('open'); panel.querySelector('summary')?.focus(); return }
      }
      if (event.metaKey || event.altKey || event.ctrlKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.key === 'Escape') { event.preventDefault(); if (live.current.state === 'playing') actions.current.pause(); else if (live.current.state === 'paused') void actions.current.start(); return }
      if (live.current.state !== 'playing') return
      const direction = keyDirections[event.key] ?? keyDirections[event.key.toLowerCase()]
      if (direction) {
        event.preventDefault()
        if (!pressed.current.has(direction)) { pressed.current.add(direction); hold.current = -.2; actions.current.step(direction) }
      } else if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault(); if (!event.repeat) actions.current.placeMark()
      }
    }
    const keyUp = (event: KeyboardEvent) => { const direction = keyDirections[event.key] ?? keyDirections[event.key.toLowerCase()]; if (direction) pressed.current.delete(direction) }
    const hidden = () => { if (document.hidden) actions.current.pause() }
    const blur = () => actions.current.pause()
    const hashChange = () => { const settings = parseCode(location.hash); if (settings) actions.current.replace(settings) }
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp)
    document.addEventListener('visibilitychange', hidden); window.addEventListener('blur', blur); window.addEventListener('hashchange', hashChange)
    return () => {
      media.removeEventListener('change', change); window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp)
      document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', blur); window.removeEventListener('hashchange', hashChange)
      save(live.current); audio.current.close()
    }
  }, [])

  useAnimation((dt, time) => {
    const current = live.current
    if (current.state === 'playing') {
      current.elapsed += dt; clockTick.current += dt
      const direction = padDirection.current ?? Array.from(pressed.current).at(-1)
      hold.current += dt
      if (direction && hold.current > .145) { hold.current = 0; step(direction) }
      if (clockTick.current >= .25) { clockTick.current = 0; setAttempt({ ...live.current }) }
      if (exitDistances.current.maze !== current.maze) exitDistances.current = { maze: current.maze, values: distances(current.maze, current.maze.exit) }
      audio.current.guidance(exitDistances.current.values[indexOf(current.maze, live.current.player)], soundRef.current && guidanceRef.current)
    }
    if (canvas.current) renderScene(canvas.current, { maze: live.current.maze, player: live.current.player, marks: live.current.marks, facing: live.current.facing, complete: live.current.state === 'won' }, time, reduced.current || live.current.state !== 'playing')
  })

  function updatePad(event: ReactPointerEvent<HTMLDivElement>, immediate = false) {
    const rect = event.currentTarget.getBoundingClientRect()
    const dx = event.clientX - rect.left - rect.width / 2, dy = event.clientY - rect.top - rect.height / 2
    const length = Math.hypot(dx, dy), scale = Math.min(1, 31 / Math.max(1, length))
    setStick({ x: dx * scale, y: dy * scale })
    const direction: Direction | null = length < 13 ? null : Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up'
    if (direction !== padDirection.current || immediate) { padDirection.current = direction; hold.current = -.14; if (direction) step(direction) }
  }
  const { settings, maze, state, steps, elapsed, marks } = attempt
  const currentMark = marks.find(m => m.x === attempt.player.x && m.y === attempt.player.y)
  const removesMark = currentMark?.type === markType && (markType === 'cross' || currentMark.direction === attempt.facing)
  const primaryLabel = state === 'paused' ? 'Продолжить' : 'Начать'
  return <main className="maze-app" data-state={state} data-seed={settings.seed} data-size={settings.size} data-branches={settings.branches} data-player-x={attempt.player.x} data-player-y={attempt.player.y} data-steps={steps} data-marks={marks.length} data-elapsed={Math.floor(elapsed)} data-audio={audioState}>
    <AppHeader title="Туман" />
    <div className="game-meta"><p>{state === 'won' ? 'Выход найден' : state === 'paused' ? 'Пауза' : 'Найдите выход'}<span>{SIZES[settings.size]} × {SIZES[settings.size]}</span></p><div className="counters"><span aria-label={`Время ${clock(elapsed)}`} data-testid="time">{clock(elapsed)}</span><span>{steps} <span className="muted">{stepWord(steps)}</span></span></div>
      <div className="disclosures">
        <details name="maze-panel" ref={settingsDetails} onToggle={event => { if (event.currentTarget.open) { codeDetails.current?.removeAttribute('open'); pause() } }}><summary aria-label="Лабиринт и звук" title={t('Лабиринт и звук')}><Settings2 className="panel-open-icon" size={19} aria-hidden="true" /><X className="panel-close-icon" size={19} aria-hidden="true" /><span>Лабиринт и звук</span></summary><div className="settings-content">
          <fieldset><legend>Размер</legend><div className="segments">{(Object.keys(SIZES) as Size[]).map(size => <button key={size} onClick={() => setDraftSize(size)} aria-label={sizeNames[size]} aria-pressed={draftSize === size}>{sizeNames[size]}<span>{SIZES[size]} × {SIZES[size]}</span></button>)}</div></fieldset>
          <fieldset><legend>Развилки</legend><div className="segments">{(Object.keys(branchNames) as Branches[]).map(branch => <button key={branch} onClick={() => setDraftBranches(branch)} aria-pressed={draftBranches === branch}>{branchNames[branch]}</button>)}</div><p>{draftBranches === 'low' ? 'Длиннее прямые коридоры.' : draftBranches === 'high' ? 'Больше поворотов и коротких ответвлений.' : 'Прямые проходы и повороты.'}</p></fieldset>
          <label className="check-row"><input type="checkbox" checked={guidance} onChange={event => setGuidance(event.target.checked)} /><span>Звуковой ориентир<span>Гул усиливается по мере приближения к выходу.</span></span></label>
          <button className="secondary create-maze" onClick={() => replace(randomSettings())}><Shuffle size={17} aria-hidden="true" />Создать лабиринт</button>
        </div></details>
        <details name="maze-panel" ref={codeDetails} onToggle={event => { if (event.currentTarget.open) { settingsDetails.current?.removeAttribute('open'); pause() } }}><summary aria-label="Код лабиринта" title={t('Код лабиринта')}><Link className="panel-open-icon" size={19} aria-hidden="true" /><X className="panel-close-icon" size={19} aria-hidden="true" /><span>Код лабиринта</span></summary><div className="share-content"><div className="current-code"><span>{encodeCode(settings)}</span><button className="icon-button" onClick={() => void copy('code')} aria-label="Скопировать код"><Copy size={18} aria-hidden="true" /></button><button className="icon-button" onClick={() => void copy('link')} aria-label="Скопировать ссылку"><Link size={18} aria-hidden="true" /></button></div><form onSubmit={event => { event.preventDefault(); const parsed = parseCode(codeInput); if (!parsed) { setCodeError('Введите код вида T1-SN-4O9 или ссылку с этим кодом.'); return } replace(parsed); setCodeInput('') }}><label htmlFor="maze-code">Открыть по коду или ссылке</label><div className="code-entry"><input id="maze-code" value={codeInput} onChange={event => { setCodeInput(event.target.value); setCodeError('') }} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="T1-SN-4O9" maxLength={2048} aria-invalid={Boolean(codeError)} aria-describedby={codeError ? 'code-error' : undefined} /><button className="secondary" type="submit">Открыть</button></div>{codeError && <p id="code-error" className="error" role="alert">{codeError}</p>}</form><p>Код сохраняет карту, размер и развилки. Попытка начинается заново.</p></div></details>
      </div>
    </div>
    <div className="game-stage">
    <section className="maze-field" aria-label="Лабиринт с фонарём">
      <canvas ref={canvas} tabIndex={0} aria-label={labels.canvas} aria-describedby="maze-controls-help">Клавиши WASD и стрелки перемещают фонарь, пробел оставляет метку.</canvas>
      <div className="field-actions">
        <button className="icon-button" onClick={() => void toggleSound()} aria-label={sound ? 'Выключить звук' : 'Включить звук'} aria-pressed={sound} title={sound ? 'Выключить звук' : 'Включить звук'}>{sound ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}</button>
        {state === 'playing' && <button className="icon-button" onClick={pause} aria-label="Пауза" title="Пауза · Esc"><Pause size={19} aria-hidden="true" /></button>}
      </div>
      {state === 'won' && <div className="lantern-label" aria-hidden="true"><Flame size={15} /><span>Кратчайший путь</span></div>}
      {(state === 'ready' || state === 'paused') && <div className="scene-prompt"><button className="primary" onClick={() => void start()} data-testid="start" title={state === 'ready' ? labels.startTip : undefined}><Play size={17} aria-hidden="true" />{primaryLabel}</button></div>}
      <p className={`notice${notice ? ' has-notice' : ''}`} role="status" aria-live="polite">{notice.startsWith('arrow:') ? <>{t('Стрелка')}: {t(directionNames[notice.slice(6) as Direction]).toLowerCase()}.</> : notice}</p>
    </section>
    {state === 'won' ? <section className="finish" aria-label={labels.result}><div><h2>Лабиринт пройден</h2><p>{clock(elapsed)} · {steps} {stepWord(steps)} · {marks.length} {markWord(marks.length)}</p></div><div className="finish-actions"><button className="secondary" onClick={() => replace(settings)} data-testid="retry"><RotateCcw size={17} />Ещё раз</button><button className="primary" onClick={() => replace(randomSettings())}><Shuffle size={17} />Новый</button></div></section> : <section className="controls" aria-label="Управление">
      <div className="movement"><h2 className="dock-heading">{labels.movement}</h2><p id="maze-controls-help" className="keyboard-help">WASD / стрелки</p><div className="joystick" role="group" aria-label="Джойстик движения" data-testid="joystick" onPointerDown={event => {
        if ((event.target as HTMLElement).closest('button') || padPointer.current !== null || state !== 'playing') return
        event.preventDefault(); padPointer.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); updatePad(event, true)
      }} onPointerMove={event => { if (event.pointerId === padPointer.current) updatePad(event) }} onPointerUp={event => { if (event.pointerId === padPointer.current) { padPointer.current = null; padDirection.current = null; setStick({ x: 0, y: 0 }) } }} onPointerCancel={() => { padPointer.current = null; padDirection.current = null; setStick({ x: 0, y: 0 }) }} onLostPointerCapture={() => { padPointer.current = null; padDirection.current = null; setStick({ x: 0, y: 0 }) }}>
        <div className="stick" style={{ transform: `translate(${stick.x}px, ${stick.y}px)` }} aria-hidden="true" />
        {(Object.keys(DIRECTIONS) as Direction[]).map(direction => { const Icon = icons[direction]; return <button key={direction} className={`pad-button pad-${direction}`} aria-label={directionNames[direction]} disabled={state !== 'playing'} onClick={() => { step(direction); canvas.current?.focus({ preventScroll: true }) }}><Icon size={18} /></button> })}
      </div></div>
      <div className="mark-controls"><div className="mark-copy"><h2 className="dock-heading">{labels.markers}</h2><p>{labels.markerHint}</p></div><div className="mark-types" role="group" aria-label="Тип метки"><button aria-label="Метка стрелка" title="Стрелка указывает в сторону последнего движения." aria-pressed={markType === 'arrow'} onClick={() => setMarkType('arrow')}><ArrowUp size={19} aria-hidden="true" /><span>Стрелка</span></button><button aria-label="Метка крест" aria-pressed={markType === 'cross'} onClick={() => setMarkType('cross')}><X size={19} aria-hidden="true" /><span>Крест</span></button></div><button className="mark-button" onClick={placeMark} disabled={state !== 'playing'} data-testid="place-mark" title={labels.markTip}>{removesMark ? <X size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}{removesMark ? labels.removeMark : currentMark ? 'Изменить метку' : 'Оставить метку'}</button><p className="mark-help">{marks.length} {markWord(marks.length)}</p><p className="visibility-hint">{labels.visibilityHint}</p></div>
    </section>}
    </div>
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
