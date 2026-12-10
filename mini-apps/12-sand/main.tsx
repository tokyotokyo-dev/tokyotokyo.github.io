/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useLocale, formatNumber, t } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { AppHeader, haptic } from '../shared/experience'
import { MATERIALS, PRESETS, SAND, EMPTY, SandWorld, type Material, type Preset } from './simulation'
import { MATERIAL_ICONS, type MaterialIconName } from './material-icons'
import '../shared/independent.css'
import './style.css'

type IconName = 'pause' | 'play' | 'step' | 'reset' | 'clear'
function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    pause: <><path d="M8 5v14M16 5v14" /></>,
    play: <path d="m8 4 12 8-12 8Z" />,
    step: <><path d="m5 5 10 7-10 7Z" /><path d="M19 5v14" /></>,
    reset: <><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" /></>,
    clear: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></>,
  }
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function MaterialIcon({ name }: { name: string }) {
  const icon = MATERIAL_ICONS[name as MaterialIconName]
  if (!icon) return null
  const colors = { '--material-dark': icon.dark, '--material-light': icon.light, '--material-highlight': icon.highlight } as CSSProperties
  return <svg className="sand-material-icon" data-material-icon={name} viewBox="0 0 24 24" width="24" height="24" shapeRendering="crispEdges" style={colors} aria-hidden="true" focusable="false">
    <path d={icon.primary} fill="var(--material-icon-ink)" />
    <path d={icon.detail} fill="var(--material-icon-detail)" />
  </svg>
}

type Point = { x: number; y: number }
const formatter = { format: formatNumber }

function App() {
  useLocale()
  const [material, setMaterial] = useState<Material>(SAND)
  const [brushSize, setBrushSize] = useState(5)
  const [running, setRunning] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [preset, setPreset] = useState<Preset>('hourglass')
  const [particles, setParticles] = useState(0)
  const [message, setMessage] = useState('')
  const [canvasError, setCanvasError] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const world = useRef<SandWorld | null>(null)
  const image = useRef<ImageData | null>(null)
  const context = useRef<CanvasRenderingContext2D | null>(null)
  const pointer = useRef<{ id: number; point: Point; erasing: boolean } | null>(null)
  const cursor = useRef<Point | null>(null)
  const keyboardCursor = useRef(false)
  const dirty = useRef(true)
  const runningRef = useRef(running)
  const brushRef = useRef(brushSize)
  const materialRef = useRef(material)
  const presetRef = useRef(preset)
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches)
  const accumulator = useRef(0)
  runningRef.current = running; brushRef.current = brushSize; materialRef.current = material; presetRef.current = preset

  const publish = () => {
    const simulation = world.current, target = canvas.current
    if (!simulation || !target) return
    target.dataset.particles = String(simulation.particles)
    target.dataset.counts = JSON.stringify(Array.from(simulation.counts))
    target.dataset.steps = String(simulation.ticks)
    target.dataset.explosions = String(simulation.explosions)
    target.dataset.hash = String(simulation.checksum())
    target.dataset.running = String(runningRef.current)
    setParticles(simulation.particles)
  }

  const render = () => {
    if (!world.current || !context.current || !image.current) return
    world.current.render(context.current, image.current, cursor.current ? { ...cursor.current, radius: brushRef.current } : null, reduced.current)
    dirty.current = false
  }

  useEffect(() => {
    const target = canvas.current, container = stage.current
    if (!target || !container) return
    const drawing = target.getContext('2d', { alpha: false })
    if (!drawing) { setCanvasError(true); return }
    context.current = drawing
    const resize = () => {
      const bounds = container.getBoundingClientRect()
      // A capped logical grid keeps rendering cost independent of device pixel ratio.
      const scale = Math.max(2.15, bounds.width / 320, bounds.height / 300)
      const width = Math.max(100, Math.round(bounds.width / scale))
      const height = Math.max(100, Math.round(bounds.height / scale))
      if (world.current?.width === width && world.current?.height === height) return
      if (world.current) world.current = world.current.resized(width, height)
      else { world.current = new SandWorld(width, height); world.current.preset(presetRef.current) }
      target.width = width; target.height = height
      image.current = drawing.createImageData(width, height)
      cursor.current = null
      dirty.current = true; render(); publish()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)

    let request = 0, previous = 0, metricTime = 0, slowFrames = 0
    const frame = (time: number) => {
      const dt = previous ? Math.min((time - previous) / 1000, .05) : 0
      previous = time
      metricTime += dt
      const start = performance.now()
      const simulation = world.current
      if (simulation && runningRef.current) {
        accumulator.current += dt
        // Fixed 60Hz physics, at most three catch-up ticks, with a bounded workload.
        let steps = 0
        while (accumulator.current >= 1 / 60 && steps < 3) {
          const active = pointer.current
          if (active) simulation.brush(active.point.x, active.point.y, brushRef.current, active.erasing ? EMPTY : materialRef.current)
          simulation.step(); accumulator.current -= 1 / 60; steps++
        }
        if (steps === 3) accumulator.current = 0
        dirty.current = true
      } else accumulator.current = 0
      if (dirty.current) render()
      if (performance.now() - start > 18) slowFrames++
      else slowFrames = Math.max(0, slowFrames - 1)
      if (slowFrames > 40 && simulation && simulation.width > 125 && simulation.height > 125) {
        const width = Math.round(simulation.width * .83), height = Math.round(simulation.height * .83)
        world.current = simulation.resized(width, height)
        target.width = width; target.height = height; image.current = drawing.createImageData(width, height)
        if (pointer.current) pointer.current.point = { x: pointer.current.point.x * width / simulation.width, y: pointer.current.point.y * height / simulation.height }
        cursor.current = null; slowFrames = 0; dirty.current = true
      }
      if (metricTime >= .3) { publish(); metricTime = 0 }
      request = requestAnimationFrame(frame)
    }
    const visibility = () => {
      cancelAnimationFrame(request)
      previous = 0; accumulator.current = 0; metricTime = 0
      pointer.current = null
      if (!document.hidden) request = requestAnimationFrame(frame)
    }
    document.addEventListener('visibilitychange', visibility)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const motionChange = () => { reduced.current = motion.matches; if (motion.matches) setRunning(false) }
    motion.addEventListener('change', motionChange)
    if (!document.hidden) request = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(request); observer.disconnect(); document.removeEventListener('visibilitychange', visibility); motion.removeEventListener('change', motionChange); pointer.current = null }
  }, [])

  useEffect(() => { if (canvas.current) canvas.current.dataset.running = String(running); accumulator.current = 0 }, [running])

  const selectMaterial = (id: Material) => { setMaterial(id); setMessage(''); haptic('soft') }
  const choosePreset = (next: Preset) => {
    setPreset(next); presetRef.current = next; pointer.current = null
    world.current?.preset(next); accumulator.current = 0; dirty.current = true; render(); publish()
    setMessage(next === 'empty' ? t('Поле пустое') : `Сцена «${t(PRESETS.find(item => item.id === next)?.name ?? '')}» загружена`)
    haptic('light')
  }
  const clear = () => {
    pointer.current = null; world.current?.clear(); dirty.current = true; render(); publish()
    setMessage(t('Поле очищено')); haptic('light')
  }
  const toggleRunning = () => {
    runningRef.current = !runningRef.current
    accumulator.current = 0
    setRunning(runningRef.current)
    publish()
    haptic('soft')
  }
  const step = () => {
    if (runningRef.current) return
    world.current?.step(); dirty.current = true; render(); publish(); setMessage(t('Выполнен один шаг'))
  }
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect(), simulation = world.current
    if (!simulation) return { x: 0, y: 0 }
    return {
      x: Math.max(0, Math.min(simulation.width - 1, (event.clientX - bounds.left) / bounds.width * simulation.width)),
      y: Math.max(0, Math.min(simulation.height - 1, (event.clientY - bounds.top) / bounds.height * simulation.height)),
    }
  }
  const down = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pointer.current || (event.button !== 0 && event.button !== 2)) return
    event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId)
    const position = point(event)
    pointer.current = { id: event.pointerId, point: position, erasing: event.button === 2 }
    cursor.current = position; keyboardCursor.current = false
    world.current?.brush(position.x, position.y, brushSize, event.button === 2 ? EMPTY : material)
    dirty.current = true; render(); publish(); setMessage('')
  }
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pointer.current && pointer.current.id !== event.pointerId) return
    const position = point(event), active = pointer.current
    if (active) {
      world.current?.stroke(active.point.x, active.point.y, position.x, position.y, brushSize, active.erasing ? EMPTY : material)
      active.point = position
    }
    cursor.current = event.pointerType === 'mouse' || active ? position : null
    keyboardCursor.current = false; dirty.current = true
  }
  const up = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pointer.current?.id !== event.pointerId) return
    pointer.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (event.pointerType !== 'mouse') cursor.current = null
    dirty.current = true; publish()
  }
  const keyboard = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const simulation = world.current
    if (!simulation) return
    if (event.key.toLowerCase() === 'p') { event.preventDefault(); toggleRunning(); return }
    if (event.key === '.') { event.preventDefault(); step(); return }
    const delta: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
    if (!delta[event.key] && event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault(); keyboardCursor.current = true
    const position = cursor.current ?? { x: Math.floor(simulation.width / 2), y: Math.floor(simulation.height / 3) }
    const offset = delta[event.key]
    if (offset) {
      const distance = event.shiftKey ? 8 : 2
      const next = { x: Math.max(0, Math.min(simulation.width - 1, position.x + offset.x * distance)), y: Math.max(0, Math.min(simulation.height - 1, position.y + offset.y * distance)) }
      if (event.shiftKey) simulation.stroke(position.x, position.y, next.x, next.y, brushSize, material)
      cursor.current = next
    } else { cursor.current = position; simulation.brush(position.x, position.y, brushSize, material) }
    dirty.current = true; render(); publish()
  }

  const selected = MATERIALS.find(item => item.id === material)!
  return <main className="sand-app" data-app="sand" data-preset={preset}>
    <AppHeader title="Falling Sand"/>
    <section className="sand-workspace" aria-label="Симуляция">
      <div className="sand-toolbar">
        <div className="sand-scene-row"><label htmlFor="sand-preset">Сцена</label><select id="sand-preset" value={preset} onChange={event => choosePreset(event.target.value as Preset)}>{PRESETS.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}</select></div>
        <div className="sand-playback" aria-label="Управление симуляцией">
          <button type="button" className="sand-primary" data-action="pause" aria-label={t(running ? 'Пауза' : 'Продолжить')} aria-pressed={!running} onClick={toggleRunning}><Icon name={running ? 'pause' : 'play'} /><span>{running ? 'Пауза' : 'Продолжить'}</span></button>
          <button type="button" data-action="step" aria-label={t('Один шаг')} title={t(running ? 'Поставьте на паузу, чтобы выполнить один шаг' : 'Один шаг (.)')} disabled={running} onClick={step}><Icon name="step" /><span>Шаг</span></button>
          <button type="button" data-action="reset" aria-label={t('Восстановить сцену')} title={t('Восстановить сцену')} onClick={() => choosePreset(preset)}><Icon name="reset" /><span>Заново</span></button>
          <button type="button" data-action="clear" aria-label={t('Очистить поле')} title={t('Очистить поле')} onClick={clear}><Icon name="clear" /><span>Очистить</span></button>
        </div>
      </div>
      <div className="sand-stage" ref={stage}>
          <canvas ref={canvas} className="sand-canvas" data-testid="sand-canvas" data-running={running} tabIndex={0} aria-label="Поле Falling Sand. Стрелки перемещают кисть, пробел рисует, Shift и стрелки рисуют линию, P — пауза, точка — один шаг." aria-describedby="sand-keyboard-help" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={() => { pointer.current = null }} onPointerLeave={() => { if (!pointer.current) { cursor.current = null; dirty.current = true } }} onKeyDown={keyboard} onFocus={() => { if (!cursor.current && world.current) { cursor.current = { x: world.current.width / 2, y: world.current.height / 3 }; dirty.current = true } }} onBlur={() => { if (keyboardCursor.current) { cursor.current = null; dirty.current = true } }} onContextMenu={event => event.preventDefault()}>Для рисования необходим браузер с поддержкой Canvas.</canvas>
          {canvasError && <p className="sand-canvas-error" role="alert">Не удалось открыть поле. Перезагрузите страницу в браузере с поддержкой Canvas.</p>}
      </div>
      <div className="sand-tools" aria-label={t('Материалы и кисть')}>
        <div className="sand-tools-heading"><h2>Материалы</h2></div>
        <div className="sand-materials" role="group" aria-label="Материал кисти">{MATERIALS.map(item => <button key={item.key} type="button" data-material={item.key} aria-pressed={material === item.id} onClick={() => selectMaterial(item.id)}><MaterialIcon name={item.key} /><span>{t(item.name)}</span></button>)}</div>
        <div className="sand-tool-detail"><p className="sand-material-description">{t(selected.description)}</p><div className="sand-brush"><label htmlFor="sand-brush-size"><span>Размер кисти</span><output htmlFor="sand-brush-size">{brushSize * 2 + 1} кл.</output></label><input id="sand-brush-size" type="range" min="1" max="14" step="1" value={brushSize} onChange={event => { setBrushSize(Number(event.target.value)); dirty.current = true }} aria-label="Размер кисти" /></div></div>
      </div>
      <footer className="sand-footer">
        <details className="sand-help"><summary>Управление</summary><p>{t(PRESETS.find(item => item.id === preset)?.tip ?? '')}</p><p>{t('Рисуйте пальцем или мышью. Удерживайте кисть, чтобы сыпать материал.')}</p><p id="sand-keyboard-help">{t('На поле: стрелки — кисть, пробел — рисовать, Shift + стрелки — линия. P — пауза, точка — шаг. Правая кнопка мыши — ластик.')}</p></details>
         <div className="sand-field-meta"><span><strong>{formatter.format(particles)}</strong> {t('частиц')}</span></div>
         <p className="sand-announcement" role="status" aria-live="polite">{t(message)}</p>
      </footer>
    </section>
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
