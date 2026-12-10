import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { AppHeader, readLocal, writeLocal, useAnimation } from '../shared/experience'
import { t, useLocale } from '../shared/preferences'
import { Bug, Droplets, Move3d, Pause, Play, Plus, Minus, RotateCcw, Sun, Moon } from '../shared/icons'
import { Terrarium } from './engine'
import { TerrariumScene, type CameraView } from './scene'
import '../shared/independent.css'
import './style.css'

const strings = {
  ru: { title: 'Террариум', loading: 'Загрузка террариума…', canvas: 'Террариум с гекконом. Проведите для вращения. Стрелки: камера, F: кормить, M: опрыскать.', feed: 'Кормить', waiting: 'Корм уже добавлен', mist: 'Опрыскать', pause: 'Пауза', resume: 'Продолжить', day: 'День', night: 'Ночь', light: 'Ночной свет', camera: 'Камера', orbit: 'Повернуть сцену', fit: 'Весь террариум', near: 'Приблизить', far: 'Отдалить', reset: 'Заново', fed: 'Сверчок добавлен.', eaten: 'Геккон съел сверчка.', sprayed: 'Террариум опрыскан.', error: 'Не удалось загрузить 3D-сцену.', retry: 'Повторить', lost: '3D-сцена приостановлена. Восстановите соединение.' },
  en: { title: 'Terrarium', loading: 'Loading terrarium…', canvas: 'Terrarium with a gecko. Drag to orbit. Arrows: camera, F: feed, M: mist.', feed: 'Feed', waiting: 'Food already added', mist: 'Mist', pause: 'Pause', resume: 'Resume', day: 'Day', night: 'Night', light: 'Night light', camera: 'Camera', orbit: 'Rotate scene', fit: 'Fit terrarium', near: 'Zoom in', far: 'Zoom out', reset: 'Reset', fed: 'Cricket added.', eaten: 'The gecko ate the cricket.', sprayed: 'Terrarium misted.', error: 'Could not load the 3D scene.', retry: 'Try again', lost: 'The 3D scene stopped. Restore the connection.' },
}
function App() {
  const locale = useLocale(), copy = strings[locale]
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TerrariumScene | null>(null), engine = useRef(new Terrarium())
  const [night, setNight] = useState(() => readLocal('terrarium', { night: false }).night === true)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [ready, setReady] = useState(false), [error, setError] = useState<'' | 'error' | 'lost'>(''), [attempt, setAttempt] = useState(0)
  const [cameraView, setCameraView] = useState<CameraView>('gecko'), cameraChoice = useRef<CameraView>('gecko')
  const [notice, setNotice] = useState<'' | 'fed' | 'eaten' | 'sprayed' | 'waiting'>(''), [eaten, setEaten] = useState(0), [food, setFood] = useState(false), [misted, setMisted] = useState(0)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null), reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => { engine.current.night = night; writeLocal('terrarium', { night }) }, [night])
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)'), change = () => { reduced.current = media.matches; if (media.matches) setPaused(true) }
    media.addEventListener('change', change); return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    const target = canvas.current!; let active = true; setReady(false); setError('')
    const lost = (event: Event) => { event.preventDefault(); setReady(false); setError('lost'); pointer.current = null }, restored = () => { setError(''); setReady(true) }
    target.addEventListener('webglcontextlost', lost); target.addEventListener('webglcontextrestored', restored)
    try { const scene = new TerrariumScene(target); scene.setCameraView(cameraChoice.current); view.current = scene; scene.ready.then(() => { if (active) setReady(true) }).catch(() => { if (active) setError('error') }) } catch { setError('error') }
    return () => { active = false; target.removeEventListener('webglcontextlost', lost); target.removeEventListener('webglcontextrestored', restored); view.current?.dispose(); view.current = null }
  }, [attempt])
  useAnimation(dt => { const state = engine.current; if (ready && !paused) state.step(dt); if (ready) view.current?.draw(state, paused, reduced.current); if (state.eaten !== eaten) { setEaten(state.eaten); setFood(false); setNotice('eaten') } })
  const feed = () => { if (!ready) return; const added = engine.current.feed(); setFood(Boolean(engine.current.food)); setNotice(added ? 'fed' : 'waiting') }
  const mist = () => { if (!ready) return; engine.current.mist(); setMisted(n => n + 1); setNotice('sprayed') }
  const chooseView = (value: CameraView) => { cameraChoice.current = value; setCameraView(value); view.current?.setCameraView(value) }
  const viewLabel = (key: string, english: string) => { const value = t(key); return locale === 'en' && value === key ? english : value }
  return <main className="terrarium-app" data-running={ready && !paused} data-night={night} data-fed={engine.current.feeds} data-eaten={eaten} data-misted={misted}>
    <AppHeader title={copy.title} />
    <div className="terrarium-views" role="group" aria-label={copy.camera}>
      <button disabled={!ready} aria-pressed={cameraView === 'gecko'} onClick={() => chooseView('gecko')}>{viewLabel('Геккон', 'Gecko')}</button>
      <button disabled={!ready} aria-pressed={cameraView === 'terrarium'} onClick={() => chooseView('terrarium')}>{viewLabel('Весь террариум', 'Whole terrarium')}</button>
    </div>
    <section className="terrarium-stage" aria-label={copy.title} aria-busy={!ready && !error}>
      <canvas key={attempt} ref={canvas} tabIndex={ready ? 0 : -1} role="img" aria-label={copy.canvas}
        onPointerDown={event => { if (!ready || pointer.current) return; event.currentTarget.setPointerCapture(event.pointerId); pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY } }}
        onPointerMove={event => { const p = pointer.current; if (p?.id !== event.pointerId) return; view.current?.rotate((event.clientX - p.x) * .005, (event.clientY - p.y) * .003); p.x = event.clientX; p.y = event.clientY }}
        onPointerUp={() => { pointer.current = null }} onPointerCancel={() => { pointer.current = null }} onLostPointerCapture={() => { pointer.current = null }}
        onKeyDown={event => { if (!ready) return; if (event.key.startsWith('Arrow')) { event.preventDefault(); view.current?.rotate(event.key === 'ArrowLeft' ? -.1 : event.key === 'ArrowRight' ? .1 : 0, event.key === 'ArrowUp' ? -.06 : event.key === 'ArrowDown' ? .06 : 0) } if (event.key.toLowerCase() === 'f') feed(); if (event.key.toLowerCase() === 'm') mist() }} />
      {!ready && !error && <p className="terrarium-message" role="status">{copy.loading}</p>}
      {error && <div className="terrarium-message" role="alert"><p>{copy[error]}</p><button onClick={() => { if (error === 'lost' && view.current?.restoreContext()) return; setAttempt(n => n + 1) }}>{copy.retry}</button></div>}
    </section>
    <div className="terrarium-toolbar">
      <div className="terrarium-actions">
        <button disabled={!ready || food} onClick={feed}><Bug size={18} />{copy.feed}</button>
        <button disabled={!ready} onClick={mist}><Droplets size={18} />{copy.mist}</button>
        <button disabled={!ready} onClick={() => setPaused(p => !p)} aria-pressed={paused}>{paused ? <Play size={18} /> : <Pause size={18} />}{paused ? copy.resume : copy.pause}</button>
      </div>
      <div className="terrarium-camera" role="group" aria-label={copy.camera}>
        <button disabled={!ready} aria-label={copy.orbit} title={copy.orbit} onClick={() => view.current?.rotate(.18, 0)}><Move3d size={20} /></button>
        <button disabled={!ready} aria-label={copy.near} title={copy.near} onClick={() => { if (view.current) view.current.zoom = Math.max(.72, view.current.zoom - .12) }}><Plus size={18} /></button>
        <button disabled={!ready} aria-label={copy.far} title={copy.far} onClick={() => { if (view.current) view.current.zoom = Math.min(1.65, view.current.zoom + .12) }}><Minus size={18} /></button>
      </div>
      <div className="terrarium-options"><button disabled={!ready} aria-label={copy.light} aria-pressed={night} onClick={() => setNight(n => !n)}>{night ? <Moon size={18} /> : <Sun size={18} />}{night ? copy.night : copy.day}</button><button disabled={!ready} aria-label={copy.reset} title={copy.reset} onClick={() => { engine.current.reset(); chooseView('gecko'); setEaten(0); setFood(false); setMisted(0); setNotice('') }}><RotateCcw size={19} /></button></div>
    </div>
    <p className="terrarium-status" role="status">{notice ? copy[notice] : ''}</p>
  </main>
}
createRoot(document.getElementById('root')!).render(<App />)
