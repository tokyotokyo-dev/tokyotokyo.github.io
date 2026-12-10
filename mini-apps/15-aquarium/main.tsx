/** @jsxImportSource ../shared/localized */
import { createRoot } from 'react-dom/client'
import { useLocale } from '../shared/preferences'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Pause, Play, RotateCcw, Move3d, RotateCw, Minus, Plus, Scan } from '../shared/icons'
import '../shared/independent.css'
import { AppHeader, haptic, readLocal, writeLocal, useAnimation } from '../shared/experience'
import { Aquarium } from './engine'
import { AquariumScene } from './scene'
import './style.css'

const text = {
  ru: {
    loading: 'Загрузка аквариума…',
    canvas: 'Аквариум: коснитесь стекла; проведите для пузырьков. В режиме «Осмотреть» проведите для вращения. Enter: постучать, F: кормить.',
    stage: 'Живой аквариум', controls: 'Управление аквариумом',
    fish: '20 рыб: неоны, расборы, гурами и коридорасы', camera: 'Камера', orbit: 'Осмотреть', rotating: 'Вращение',
    left: 'Повернуть влево', right: 'Повернуть вправо', closer: 'Приблизить', farther: 'Отдалить', frame: 'Весь аквариум',
    feed: 'Покормить', cancel: 'Отменить кормление', center: 'Насыпать по центру',
    pause: 'Пауза', resume: 'Продолжить', light: 'Свет', day: 'День', night: 'Ночь', nightLabel: 'Ночной свет',
    flow: 'Течение', flowLabel: 'Сила течения', reset: 'Заново', select: 'Выберите место в воде',
    initial: 'Коснитесь стекла или покормите рыб.',
    fed: 'Корм опускается, рыбки подплывают к нему.',
    fedPaused: 'Корм добавлен. Нажмите «Продолжить».',
    enough: 'В воде ещё достаточно корма.', cancelled: 'Кормление отменено.',
    selecting: 'Коснитесь воды или насыпьте корм по центру.',
    tapped: 'Рыбы успокоятся и продолжат плавать.', resetNotice: 'Аквариум заселён заново.',
    failed: 'Не удалось запустить 3D. Включите аппаратное ускорение браузера и попробуйте ещё раз.',
    lost: 'Связь с 3D-сценой прервалась. Попробуйте восстановить аквариум.', retry: 'Ещё раз',
  },
  en: {
    loading: 'Loading aquarium…',
    canvas: 'Aquarium: tap the glass; drag for bubbles. In Look around mode, drag to rotate. Enter knocks, F feeds.',
    stage: 'Live aquarium', controls: 'Aquarium controls',
    fish: '20 fish: tetras, rasboras, gouramis and corydoras', camera: 'Camera', orbit: 'Look around', rotating: 'Rotating',
    left: 'Rotate left', right: 'Rotate right', closer: 'Zoom in', farther: 'Zoom out', frame: 'Fit aquarium',
    feed: 'Feed fish', cancel: 'Cancel feeding', center: 'Feed in the centre',
    pause: 'Pause', resume: 'Resume', light: 'Light', day: 'Day', night: 'Night', nightLabel: 'Night light',
    flow: 'Current', flowLabel: 'Current strength', reset: 'Reset', select: 'Choose a spot in the water',
    initial: 'Tap the glass or feed the fish.',
    fed: 'Food is sinking. The fish are approaching it.',
    fedPaused: 'Food added. Press Resume to watch the fish feed.',
    enough: 'There is still enough food in the water.', cancelled: 'Feeding cancelled.',
    selecting: 'Tap the water or feed in the centre.',
    tapped: 'The fish will settle and continue swimming.', resetNotice: 'The aquarium has been restocked.',
    failed: 'Could not start 3D. Enable hardware acceleration in your browser and try again.',
    lost: 'The connection to the 3D scene was lost. Try restoring the aquarium.', retry: 'Try again',
  },
}
type Notice = 'initial' | 'fed' | 'fedPaused' | 'enough' | 'cancelled' | 'selecting' | 'tapped' | 'resetNotice'

function App() {
  const locale = useLocale()
  const copy = text[locale]
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Aquarium | null>(null)
  if (!engine.current) engine.current = new Aquarium()
  const saved = useRef(readLocal('aquarium', { night: false, flow: 1, created: Date.now() }))
  const [night, setNight] = useState(saved.current.night === true)
  const [flow, setFlow] = useState(Number.isFinite(saved.current.flow) ? Math.max(.2, Math.min(2, saved.current.flow)) : 1)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [feeding, setFeeding] = useState(false)
  const [orbit, setOrbit] = useState(false)
  const [error, setError] = useState<'' | 'failed' | 'lost'>('')
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const view = useRef<AquariumScene | null>(null)
  const [stats, setStats] = useState({ eaten: 0, food: 0, fed: 0, panic: false })
  const [notice, setNotice] = useState<Notice>('initial')
  const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null)
  const update = useRef(0)
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    setError(''); setReady(false)
    const target = canvas.current!
    const lost = (event: Event) => { event.preventDefault(); setReady(false); setError('lost'); pointer.current = null }
    const restored = () => { setError(''); setReady(true) }
    target.addEventListener('webglcontextlost', lost)
    target.addEventListener('webglcontextrestored', restored)
    let active = true
    try { const scene = new AquariumScene(target); view.current = scene; scene.ready.then(() => { if (active) setReady(true) }).catch(() => { if (active) setError('failed') }) } catch { setError('failed') }
    return () => {
      active = false
      target.removeEventListener('webglcontextlost', lost)
      target.removeEventListener('webglcontextrestored', restored)
      view.current?.dispose(); view.current = null
    }
  }, [attempt])
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => { reduced.current = media.matches; if (media.matches) setPaused(true) }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => { writeLocal('aquarium', { night, flow, created: saved.current.created }) }, [night, flow])
  useAnimation((dt, time) => {
    const state = engine.current!
    if (!paused && ready) state.step(dt, night, flow)
    else state.light = night ? 0 : 1
    if (ready) view.current?.draw(state, flow, reduced.current, paused)
    if (time - update.current > .25) { update.current = time; setStats({ eaten: state.eaten, food: state.food.length, fed: state.fed, panic: state.panic > .2 }) }
  })
  const point = (event: PointerEvent<HTMLCanvasElement>) => { const rect = event.currentTarget.getBoundingClientRect(); return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height } }
  const feed = (x = .5) => {
    if (!ready) return
    if (engine.current!.feed(x)) { haptic('soft'); setNotice(paused ? 'fedPaused' : 'fed'); setFeeding(false) }
    else setNotice('enough')
  }
  const toggleFeeding = () => { setFeeding(!feeding); setOrbit(false); setNotice(feeding ? 'cancelled' : 'selecting') }
  const retry = () => {
    if (error === 'lost' && view.current?.restoreContext()) return
    setAttempt(value => value + 1)
  }

  return <main className="aquarium-app" data-renderer="webgl" data-running={!paused && ready} data-night={night} data-food={stats.food} data-eaten={stats.eaten} data-fed={stats.fed} data-panic={stats.panic}>
    <AppHeader title="Аквариум" />
    <div className="aquarium-layout">
      <section className="aquarium-stage" aria-label={copy.stage}>
        <div className={`aquarium-tank ${feeding ? 'is-feeding' : orbit ? 'is-orbiting' : ''}${error ? ' has-error' : ''}`} aria-busy={!ready && !error}>
          <canvas key={attempt} ref={canvas} tabIndex={ready ? 0 : -1} role="img" aria-label={copy.canvas}
            onKeyDown={event => { if (!ready) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); engine.current!.tap(.5, .45); haptic('light') } if (event.key.toLowerCase() === 'f') feed(); if (event.key === 'Escape') { setFeeding(false); setOrbit(false); setNotice('initial') } }}
            onPointerDown={event => { if (!ready || pointer.current) return; const p = point(event); event.currentTarget.setPointerCapture(event.pointerId); pointer.current = { id: event.pointerId, ...p, moved: false } }}
            onPointerMove={event => { const active = pointer.current; if (!active || active.id !== event.pointerId) return; const p = point(event); if (Math.hypot(p.x - active.x, p.y - active.y) > .005) { active.moved = true; if (orbit) view.current?.rotate((p.x - active.x) * 2, (p.y - active.y) * .8); else { const hit = view.current?.point(p.x, p.y) ?? p; engine.current!.trail(hit.x, hit.y) }; active.x = p.x; active.y = p.y } }}
            onPointerUp={event => { const active = pointer.current; if (!active || active.id !== event.pointerId) return; const raw = point(event), p = view.current?.point(raw.x, raw.y) ?? raw; if (!active.moved) { if (feeding) feed(p.x); else { engine.current!.tap(p.x, p.y); haptic('light'); setNotice('tapped') } } pointer.current = null }}
            onPointerCancel={() => { pointer.current = null }} onLostPointerCapture={() => { pointer.current = null }} />
          {!ready && !error && <p className="aquarium-loading" role="status">{copy.loading}</p>}
          {error && <div className="aquarium-render-error" role="alert"><p>{copy[error]}</p><button onClick={retry}>{copy.retry}</button></div>}
        </div>
        <div className="aquarium-viewbar">
          <p className="aquarium-caption">{feeding ? copy.select : copy.fish}</p>
          <div className="aquarium-camera" role="group" aria-label={copy.camera}>
            <button disabled={!ready} aria-label={orbit ? copy.rotating : copy.orbit} aria-pressed={orbit} onClick={() => { setOrbit(!orbit); setFeeding(false) }}><Move3d size={18} aria-hidden="true" /><span>{orbit ? copy.rotating : copy.orbit}</span></button>
            <button disabled={!ready} aria-label={copy.left} title={copy.left} onClick={() => view.current?.rotate(-.15, 0)}><RotateCcw size={18} aria-hidden="true" /></button>
            <button disabled={!ready} aria-label={copy.right} title={copy.right} onClick={() => view.current?.rotate(.15, 0)}><RotateCw size={18} aria-hidden="true" /></button>
            <button disabled={!ready} aria-label={copy.closer} title={copy.closer} onClick={() => { if (view.current) view.current.zoom = Math.max(.5, view.current.zoom - .08) }}><Plus size={18} aria-hidden="true" /></button>
            <button disabled={!ready} aria-label={copy.farther} title={copy.farther} onClick={() => { if (view.current) view.current.zoom = Math.min(1.3, view.current.zoom + .08) }}><Minus size={18} aria-hidden="true" /></button>
            <button disabled={!ready} aria-label={copy.frame} title={copy.frame} onClick={() => view.current?.resetCamera()}><Scan size={18} aria-hidden="true" /></button>
          </div>
        </div>
      </section>
      <aside className="aquarium-controls" aria-label={copy.controls}>
        <div className="aquarium-dock">
          <div className="aquarium-actions">
            <button disabled={!ready} className="aquarium-feed" aria-pressed={feeding} onClick={toggleFeeding}>{feeding ? copy.cancel : copy.feed}</button>
            <button disabled={!ready} aria-pressed={paused} onClick={() => { setPaused(!paused); if (paused && notice === 'fedPaused') setNotice('fed') }}>{paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}{paused ? copy.resume : copy.pause}</button>
          </div>
          <div className="aquarium-control-row"><span>{copy.light}</span><button disabled={!ready} aria-label={copy.nightLabel} aria-pressed={night} onClick={() => { setNight(!night); haptic('soft') }}>{night ? copy.night : copy.day}<span className={`aquarium-switch ${night ? 'on' : ''}`} aria-hidden="true" /></button></div>
          <label className="aquarium-current"><span>{copy.flow}<output>{flow.toFixed(1)}×</output></span><input disabled={!ready} aria-label={copy.flowLabel} type="range" min="0.2" max="2" step="0.1" value={flow} onChange={event => setFlow(Number(event.target.value))} /></label>
          <button disabled={!ready} className="aquarium-reset" onClick={() => { engine.current!.reset(); view.current?.resetCamera(); setOrbit(false); setFeeding(false); setNotice('resetNotice'); setStats({ eaten: 0, food: 0, fed: 0, panic: false }) }}><RotateCcw size={16} aria-hidden="true" />{copy.reset}</button>
        </div>
        <div className="aquarium-status"><p className="aquarium-notice" role="status">{copy[notice]}</p>{feeding && <button disabled={!ready} className="aquarium-feed-center" onClick={() => feed()}>{copy.center}</button>}</div>
      </aside>
    </div>
  </main>
}
createRoot(document.getElementById('root')!).render(<App />)
