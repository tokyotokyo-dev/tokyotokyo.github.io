/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowUp, Check, ChevronDown, Download, Eraser, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Grid2X2, Layers2, Minus, PaintBucket, Pencil, Pipette, Plus, Redo2, RotateCcw, Trash2, Undo2, X } from '../shared/icons'
import { AppHeader, downloadBlob, haptic, readLocal } from '../shared/experience'
import { cloneDrawing, composite, exportDrawing, makeTemplate, MAX_LAYERS, PALETTE, paint, renderPixels, SIZE, STORAGE_KEY, templateNames, validDrawing, blankLayer, type Drawing, type Layer, type Pixel, type Point, type Template, type Tool } from './editor'
import '../shared/independent.css'
import './style.css'

type View = { zoom: number; x: number; y: number }
type Stroke = { before: Drawing; working: Drawing; last: Point; tool: Tool; color: string; horizontal: boolean; vertical: boolean }
type Gesture = { view: View; distance: number; middle: Point }
type Lens = { clientX: number; clientY: number; pixel: Point }
const tools = [
  { id: 'pencil', name: 'Карандаш', key: 'B', Icon: Pencil },
  { id: 'eraser', name: 'Ластик', key: 'E', Icon: Eraser },
  { id: 'fill', name: 'Заливка', key: 'G', Icon: PaintBucket },
  { id: 'eyedropper', name: 'Пипетка', key: 'I', Icon: Pipette },
] as const
const templates: Template[] = ['cat', 'ghost', 'ship', 'empty']
const templateDrawings = templates.map(makeTemplate)
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const displayName = (value: { name: string; nameIsAutomatic?: boolean }) => value.nameIsAutomatic ? value.name.split(' + ').map(t).join(' + ') : value.name

function PixelImage({ pixels, label, className = '', localize = true }: { pixels: Pixel[]; label: string; className?: string; localize?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { if (ref.current) renderPixels(ref.current, pixels) }, [pixels])
  return <canvas ref={ref} width={SIZE} height={SIZE} className={className} role="img" aria-label={label} data-localize={localize ? undefined : false} />
}

function Magnifier({ lens, pixels }: { lens: Lens; pixels: Pixel[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 9, 9)
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
      const px = lens.pixel.x + x - 4, py = lens.pixel.y + y - 4
      const c = px >= 0 && py >= 0 && px < SIZE && py < SIZE ? pixels[py * SIZE + px] : null
      if (c) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1) }
    }
  }, [lens, pixels])
  return <div className="magnifier" data-magnifier aria-hidden="true" style={{ left: clamp(lens.clientX, 56, window.innerWidth - 56), top: Math.max(8, lens.clientY - 124) }}>
    <canvas ref={ref} width={9} height={9} /><span /><small>{lens.pixel.x + 1}, {lens.pixel.y + 1}</small>
  </div>
}

function App() {
  const locale = useLocale()
  const [drawing, setDrawing] = useState<Drawing>(() => {
    const stored = readLocal<unknown>(STORAGE_KEY, null)
    return validDrawing(stored) ? cloneDrawing(stored) : makeTemplate('cat')
  })
  const current = useRef(drawing)
  const history = useRef<{ past: Drawing[]; future: Drawing[] }>({ past: [], future: [] })
  const [historyCount, setHistoryCount] = useState({ past: 0, future: 0 })
  const [tool, setTool] = useState<Tool>('pencil')
  const [color, setColor] = useState('#2867db')
  const [hex, setHex] = useState('#2867db')
  const [horizontal, setHorizontal] = useState(false)
  const [vertical, setVertical] = useState(false)
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 })
  const viewRef = useRef(view)
  const [baseSize, setBaseSize] = useState(256)
  const [grid, setGrid] = useState(false)
  const [lens, setLens] = useState<Lens | null>(null)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [keyboardCursor, setKeyboardCursor] = useState(false)
  const [format, setFormat] = useState<'png' | 'webp'>('png')
  const [exporting, setExporting] = useState(false)
  const [exportNotice, setExportNotice] = useState('')
  const [panel, setPanel] = useState<'palette' | 'layers' | 'preview'>('palette')
  const [notice, setNotice] = useState('')
  const [saveState, setSaveState] = useState('Сохранено на устройстве')
  const stageRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileRef = useRef<HTMLDetailsElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const stroke = useRef<Stroke | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const gestureBlocked = useRef(false)
  const mousePan = useRef<{ point: Point; view: View } | null>(null)
  const pixels = composite(drawing.layers)
  const activeIndex = drawing.layers.findIndex(layer => layer.id === drawing.activeId)
  const activeLayer = drawing.layers[activeIndex]
  const canMerge = activeIndex > 0 && activeLayer.visible && drawing.layers[activeIndex - 1].visible

  function save(next: Drawing) {
    try {
      localStorage.setItem(`portfolio:${STORAGE_KEY}`, JSON.stringify(next))
      setSaveState('Сохранено на устройстве')
    } catch { setSaveState('Память недоступна · скачайте рисунок') }
  }
  function show(next: Drawing) { current.current = next; setDrawing(next) }
  function syncHistory() { setHistoryCount({ past: history.current.past.length, future: history.current.future.length }) }
  function commit(next: Drawing, before = current.current) {
    if (JSON.stringify(next) === JSON.stringify(before)) return
    history.current.past.push(cloneDrawing(before))
    if (history.current.past.length > 60) history.current.past.shift()
    history.current.future = []
    show(next); save(next); syncHistory()
  }
  function cancelStroke() {
    if (stroke.current) { show(stroke.current.before); stroke.current = null }
    setLens(null)
  }
  function finishStroke() {
    const session = stroke.current
    stroke.current = null; setLens(null)
    if (session) commit(session.working, session.before)
  }
  function undo() {
    cancelStroke()
    const previous = history.current.past.pop()
    if (!previous) return
    history.current.future.push(cloneDrawing(current.current))
    show(previous); save(previous); syncHistory(); setNotice('Действие отменено')
  }
  function redo() {
    cancelStroke()
    const next = history.current.future.pop()
    if (!next) return
    history.current.past.push(cloneDrawing(current.current))
    show(next); save(next); syncHistory(); setNotice('Действие повторено')
  }
  function chooseColor(next: string) { setColor(next.toLowerCase()); setHex(next.toLowerCase()) }
  function changeLayer(operation: (next: Drawing) => void) {
    finishStroke()
    const next = cloneDrawing(current.current)
    operation(next); commit(next); haptic()
  }
  function selectLayer(id: string) {
    finishStroke()
    const next = { ...current.current, activeId: id }
    show(next); save(next)
  }
  function addLayer() {
    if (current.current.layers.length >= MAX_LAYERS) return
    changeLayer(next => {
      let n = 1
      while (next.layers.some(l => l.name === `Слой ${n}`)) n++
      const layer = blankLayer(`Слой ${n}`, true)
      const i = next.layers.findIndex(l => l.id === next.activeId)
      next.layers.splice(i + 1, 0, layer); next.activeId = layer.id
    })
    setNotice('Добавлен прозрачный слой')
  }
  function reorder(direction: number) {
    changeLayer(next => {
      const i = next.layers.findIndex(l => l.id === next.activeId), to = i + direction
      if (to < 0 || to >= next.layers.length) return
      const [layer] = next.layers.splice(i, 1); next.layers.splice(to, 0, layer)
    })
  }
  function merge() {
    if (!canMerge) return
    changeLayer(next => {
      const i = next.layers.findIndex(l => l.id === next.activeId)
      const lower = next.layers[i - 1], upper = next.layers[i]
      upper.pixels.forEach((c, p) => { if (c) lower.pixels[p] = c })
      lower.name = `${lower.name} + ${upper.name}`.slice(0, 40)
      lower.nameIsAutomatic = !!lower.nameIsAutomatic && !!upper.nameIsAutomatic
      next.layers.splice(i, 1); next.activeId = lower.id
    })
    setNotice('Слой объединён с нижним')
  }
  function removeLayer() {
    if (drawing.layers.length <= 1) return
    changeLayer(next => {
      const i = next.layers.findIndex(l => l.id === next.activeId)
      next.layers.splice(i, 1); next.activeId = next.layers[Math.max(0, i - 1)].id
    })
    setNotice('Слой удалён. Можно отменить')
  }
  function loadTemplate(kind: Template) {
    finishStroke(); commit(makeTemplate(kind)); dialogRef.current?.close()
    updateView({ zoom: 1, x: 0, y: 0 }); setCursor(null)
    setNotice(`Открыт шаблон «${templateNames[kind]}». Предыдущий рисунок можно вернуть отменой`)
  }
  async function download() {
    finishStroke(); setExporting(true); setExportNotice('')
    try {
      const blob = await exportDrawing(current.current, format)
      downloadBlob(blob, `pixel-stickers.${format}`)
      const message = `${format.toUpperCase()} · 512 × 512 готов к скачиванию`
      setNotice(message); setExportNotice(message); haptic('light')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось подготовить файл'
      setNotice(message); setExportNotice(message)
    }
    finally { setExporting(false) }
  }
  function updateView(next: View) {
    const stage = stageRef.current
    const zoom = clamp(next.zoom, 1, 8)
    const limitX = Math.max(0, (baseSize * zoom - (stage?.clientWidth ?? baseSize)) / 2 + 24)
    const limitY = Math.max(0, (baseSize * zoom - (stage?.clientHeight ?? baseSize)) / 2 + 24)
    const bounded = { zoom, x: zoom === 1 ? 0 : clamp(next.x, -limitX, limitX), y: zoom === 1 ? 0 : clamp(next.y, -limitY, limitY) }
    viewRef.current = bounded; setView(bounded)
  }
  function zoomBy(factor: number) {
    finishStroke()
    const old = viewRef.current, zoom = clamp(old.zoom * factor, 1, 8), ratio = zoom / old.zoom
    updateView({ zoom, x: old.x * ratio, y: old.y * ratio })
  }
  function pointAt(clientX: number, clientY: number): Point | null {
    const rect = boardRef.current?.getBoundingClientRect()
    if (!rect) return null
    const x = Math.floor((clientX - rect.left) / rect.width * SIZE), y = Math.floor((clientY - rect.top) / rect.height * SIZE)
    return x >= 0 && x < SIZE && y >= 0 && y < SIZE ? { x, y } : null
  }
  function beginStroke(point: Point) {
    if (tool === 'eyedropper') {
      const picked = composite(current.current.layers)[point.y * SIZE + point.x]
      if (picked) { chooseColor(picked); setTool('pencil'); setNotice(`Выбран цвет ${picked.toUpperCase()}`) }
      else setNotice('Прозрачный пиксель: здесь нет цвета')
      return
    }
    const active = current.current.layers.find(l => l.id === current.current.activeId)
    if (!active?.visible) { setNotice('Слой скрыт. Включите его видимость, чтобы рисовать'); return }
    const before = cloneDrawing(current.current), working = cloneDrawing(before)
    paint(working, point, point, tool, color, horizontal, vertical)
    stroke.current = { before, working, last: point, tool, color, horizontal, vertical }
    show(cloneDrawing(working))
  }
  function gestureData(): { distance: number; middle: Point } | null {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return null
    return { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }
  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size >= 2) {
      cancelStroke(); gestureBlocked.current = true
      const data = gestureData()
      if (data) gesture.current = { ...data, view: { ...viewRef.current } }
      return
    }
    if (event.button === 1 || event.altKey) {
      mousePan.current = { point: { x: event.clientX, y: event.clientY }, view: { ...viewRef.current } }; return
    }
    if (gestureBlocked.current) return
    setKeyboardCursor(false)
    const point = pointAt(event.clientX, event.clientY)
    if (point) {
      setCursor(point); beginStroke(point)
      if (event.pointerType === 'touch' && viewRef.current.zoom > 1 && (tool === 'pencil' || tool === 'eraser')) setLens({ clientX: event.clientX, clientY: event.clientY, pixel: point })
    }
  }
  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const data = gestureData(), g = gesture.current
    if (data && g) {
      const rect = event.currentTarget.getBoundingClientRect()
      const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      const zoom = clamp(g.view.zoom * data.distance / g.distance, 1, 8), ratio = zoom / g.view.zoom
      updateView({ zoom, x: data.middle.x - center.x - (g.middle.x - center.x - g.view.x) * ratio, y: data.middle.y - center.y - (g.middle.y - center.y - g.view.y) * ratio })
      return
    }
    if (mousePan.current) {
      const pan = mousePan.current
      updateView({ ...pan.view, x: pan.view.x + event.clientX - pan.point.x, y: pan.view.y + event.clientY - pan.point.y }); return
    }
    if (gestureBlocked.current) return
    const point = pointAt(event.clientX, event.clientY), s = stroke.current
    if (!point) { if (s) s.last = { x: -1, y: -1 }; setLens(null); return }
    setCursor(point)
    if (s && s.tool !== 'fill') {
      paint(s.working, s.last.x < 0 ? point : s.last, point, s.tool, s.color, s.horizontal, s.vertical)
      s.last = point; show(cloneDrawing(s.working))
      if (event.pointerType === 'touch' && viewRef.current.zoom > 1) setLens({ clientX: event.clientX, clientY: event.clientY, pixel: point })
    }
  }
  function pointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    if (!gestureBlocked.current) finishStroke()
    if (pointers.current.size < 2) gesture.current = null
    if (!pointers.current.size) { gestureBlocked.current = false; mousePan.current = null }
    setLens(null)
  }
  function pointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    cancelStroke(); pointers.current.delete(event.pointerId); gesture.current = null; mousePan.current = null
    gestureBlocked.current = pointers.current.size > 0
  }
  function canvasKey(event: ReactKeyboardEvent<HTMLCanvasElement>) {
    if (event.key.startsWith('Arrow')) {
      event.preventDefault(); setKeyboardCursor(true)
      const p = cursor ?? { x: 15, y: 15 }
      const point = { x: clamp(p.x + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0), 0, 31), y: clamp(p.y + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0), 0, 31) }
      setCursor(point)
      const stage = stageRef.current
      if (stage && viewRef.current.zoom > 1) {
        const halfX = stage.clientWidth / 2 - 28, halfY = stage.clientHeight / 2 - 28
        const x = ((point.x + .5) / SIZE - .5) * baseSize * viewRef.current.zoom
        const y = ((point.y + .5) / SIZE - .5) * baseSize * viewRef.current.zoom
        const v = viewRef.current
        updateView({ ...v, x: clamp(v.x, -halfX - x, halfX - x), y: clamp(v.y, -halfY - y, halfY - y) })
      }
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault(); if (!event.repeat) { const point = cursor ?? { x: 15, y: 15 }; setCursor(point); setKeyboardCursor(true); beginStroke(point); finishStroke() }
    } else if (event.key === 'Escape') { cancelStroke(); setKeyboardCursor(false) }
  }

  useEffect(() => {
    save(current.current)
    const stage = stageRef.current
    if (!stage) return
    const resize = () => {
      const available = Math.min(stage.clientWidth - 24, stage.clientHeight - 24)
      const size = Math.max(32, Math.floor(Math.min(available, 512) / 32) * 32)
      setBaseSize(size)
      viewRef.current = { zoom: 1, x: 0, y: 0 }; setView(viewRef.current)
    }
    resize()
    const observer = new ResizeObserver(resize); observer.observe(stage)
    return () => observer.disconnect()
  }, [])
  useEffect(() => { if (canvasRef.current) renderPixels(canvasRef.current, pixels) }, [drawing])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.matches('input, select, textarea') || target.isContentEditable || dialogRef.current?.open) return
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo() }
        if (event.key.toLowerCase() === 'y') { event.preventDefault(); redo() }
        return
      }
      if (event.altKey) return
      const key = event.key.toLowerCase()
      const choice = tools.find(t => t.key.toLowerCase() === key)
      if (choice) { finishStroke(); setTool(choice.id) }
      if (key === 'h') setHorizontal(h => !h)
      if (key === 'v') setVertical(v => !v)
      if (key === '+' || key === '=') { event.preventDefault(); zoomBy(2) }
      if (key === '-') { event.preventDefault(); zoomBy(.5) }
      if (key === '0') { event.preventDefault(); updateView({ zoom: 1, x: 0, y: 0 }) }
    }
    const abort = () => { cancelStroke(); pointers.current.clear(); gesture.current = null; mousePan.current = null; gestureBlocked.current = false }
    const hidden = () => { if (document.hidden) abort() }
    window.addEventListener('keydown', handler); window.addEventListener('blur', abort); document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('keydown', handler); window.removeEventListener('blur', abort); document.removeEventListener('visibilitychange', hidden) }
  })
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault(); finishStroke()
      const old = viewRef.current, zoom = clamp(old.zoom * Math.exp(-event.deltaY * .008), 1, 8), ratio = zoom / old.zoom
      const rect = stage.getBoundingClientRect(), dx = event.clientX - rect.left - rect.width / 2, dy = event.clientY - rect.top - rect.height / 2
      updateView({ zoom, x: dx - (dx - old.x) * ratio, y: dy - (dy - old.y) * ratio })
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => stage.removeEventListener('wheel', wheel)
  }, [baseSize])
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (fileRef.current && !fileRef.current.contains(event.target as Node)) fileRef.current.open = false
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && fileRef.current?.open) {
        fileRef.current.open = false
        fileRef.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape) }
  }, [])

  return <div className="pixel-app" data-app="pixels" data-tool={tool} data-layer-count={drawing.layers.length}>
    <AppHeader title="Pixel Stickers" />
    <main className="editor-layout">
      <div className="document-bar">
          <button className="template-trigger" data-action="templates" onClick={() => dialogRef.current?.showModal()} title="Выбрать шаблон"><span data-localize={false}>{displayName(drawing)}</span><ChevronDown size={16} /></button>
          <span className="dimensions">32 × 32</span>
          <div className="history-actions">
            <button className="icon-button" data-action="undo" aria-label="Отменить" title="Отменить · Ctrl Z" disabled={!historyCount.past} onClick={undo}><Undo2 size={20} /></button>
            <button className="icon-button" data-action="redo" aria-label="Повторить" title="Повторить · Ctrl Shift Z" disabled={!historyCount.future} onClick={redo}><Redo2 size={20} /></button>
          </div>
          <details className="file-menu" ref={fileRef}>
            <summary><span>Файл</span><ChevronDown size={15} aria-hidden="true" /></summary>
            <section className="file-panel" aria-labelledby="export-title">
              <div className="section-heading"><h2 id="export-title">Файл</h2><span>512 × 512 px</span></div>
              <div className="export-options" role="group" aria-label="Формат скачивания"><button data-format="png" aria-pressed={format === 'png'} onClick={() => setFormat('png')}>PNG</button><button data-format="webp" aria-pressed={format === 'webp'} onClick={() => setFormat('webp')}>WebP</button></div>
              <p>Прозрачный фон</p>
              <button className="download" data-action="export" onClick={download} disabled={exporting}><Download size={18} aria-hidden="true" /><span>{exporting ? 'Экспорт…' : 'Скачать'}</span></button>
              {exportNotice && <p className="export-feedback">{exportNotice}</p>}
            </section>
          </details>
      </div>
      <section className="workarea" aria-label="Редактор стикера">
        <div className={`canvas-stage tool-${tool}`} ref={stageRef} data-canvas-stage data-zoom={view.zoom.toFixed(3)} data-pan-x={view.x.toFixed(1)} data-pan-y={view.y.toFixed(1)} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} onLostPointerCapture={event => { if (pointers.current.has(event.pointerId)) pointerCancel(event) }} onContextMenu={event => event.preventDefault()}>
          <div className="artboard" ref={boardRef} data-artboard style={{ width: baseSize, height: baseSize, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
            <canvas ref={canvasRef} width={SIZE} height={SIZE} tabIndex={0} role="application" aria-label="Холст 32 на 32. Стрелки перемещают курсор, пробел рисует выбранным инструментом" onKeyDown={canvasKey} data-pixel-canvas onFocus={() => { setKeyboardCursor(true); setCursor(c => c ?? { x: 15, y: 15 }) }} />
            {grid && <svg className="pixel-grid" viewBox="0 0 32 32" aria-hidden="true">{Array.from({ length: 31 }, (_, i) => <path key={i} d={`M${i + 1} 0V32M0 ${i + 1}H32`} />)}</svg>}
            {horizontal && <span className="mirror-axis axis-x" aria-hidden="true" />}
            {vertical && <span className="mirror-axis axis-y" aria-hidden="true" />}
            {keyboardCursor && cursor && <span className="pixel-cursor" style={{ left: `${cursor.x / SIZE * 100}%`, top: `${cursor.y / SIZE * 100}%` }} aria-hidden="true" />}
          </div>
        </div>
        <div className="canvas-controls">
          <div className="zoom-control" aria-label="Масштаб холста">
            <button className="icon-button" aria-label="Уменьшить" data-action="zoom-out" onClick={() => zoomBy(.5)} disabled={view.zoom <= 1}><Minus size={17} /></button>
            <button className="zoom-fit" aria-label="Уместить холст" title="Уместить · 0" onClick={() => updateView({ zoom: 1, x: 0, y: 0 })}>{Math.round(view.zoom * 100)}%</button>
            <button className="icon-button" aria-label="Увеличить" data-action="zoom-in" onClick={() => zoomBy(2)} disabled={view.zoom >= 8}><Plus size={17} /></button>
          </div>
          <span className="coordinate" aria-live="off">{cursor ? `${cursor.x + 1}, ${cursor.y + 1}` : 'Холст'}</span>
          <button className="grid-button" aria-label="Пиксельная сетка" aria-pressed={grid} onClick={() => setGrid(g => !g)}><Grid2X2 size={17} /><span>Сетка</span></button>
        </div>
        <p className={`working-status ${saveState.startsWith('Память') ? 'save-error' : ''}`}>{saveState}</p>
      </section>
      <div className="tools" role="group" aria-label="Инструменты">
        {tools.map(({ id, name, key, Icon }) => <button key={id} data-tool={id} aria-pressed={tool === id} aria-keyshortcuts={key} title={`${name}${id === 'fill' ? ' активного слоя' : ''} · ${key}`} onClick={() => { finishStroke(); setTool(id); haptic('soft') }}><Icon size={21} aria-hidden="true" /><span>{name}</span><kbd>{key}</kbd></button>)}
      </div>
      <aside className="tool-rail" aria-label="Настройки рисунка" data-panel={panel}>
        <div className="dock-tabs" role="group" aria-label="Настройки рисунка">
          <button data-panel="palette" aria-pressed={panel === 'palette'} aria-controls="palette-panel" onClick={() => setPanel('palette')}>Палитра</button>
          <button data-panel="layers" aria-pressed={panel === 'layers'} aria-controls="layers-panel" onClick={() => setPanel('layers')}>Слои <span>{drawing.layers.length}</span></button>
          <button data-panel="preview" aria-pressed={panel === 'preview'} aria-controls="preview-panel" onClick={() => setPanel('preview')}>Предпросмотр</button>
        </div>
        <section className="color-section dock-panel" id="palette-panel" aria-labelledby="color-title">
          <div className="section-heading"><h2 id="color-title">Палитра</h2></div>
          <div className="palette" role="group" aria-label="Палитра">
            {PALETTE.map(c => <button key={c} className="swatch" data-color={c} aria-label={`Цвет ${c.toUpperCase()}`} aria-pressed={color === c} onClick={() => chooseColor(c)}><span style={{ '--swatch': c } as CSSProperties}>{color === c && <Check size={17} color={['#26313d', '#2867db'].includes(c) ? '#ffffff' : '#26313d'} />}</span></button>)}
          </div>
          <div className="custom-color"><label className="color-picker-label"><input type="color" value={color} aria-label="Выбрать свой цвет" data-custom-color onChange={event => chooseColor(event.target.value)} /><span>Свой цвет</span></label><label className="hex-control" htmlFor="custom-hex"><span>HEX</span><input id="custom-hex" className="hex-input" aria-label="HEX цвета" value={hex} maxLength={7} spellCheck={false} onChange={event => { setHex(event.target.value); if (/^#[\da-f]{6}$/i.test(event.target.value)) setColor(event.target.value.toLowerCase()) }} onBlur={() => setHex(color)} /></label></div>
          <div className="symmetry-controls" role="group" aria-label="Симметрия"><button data-symmetry="horizontal" aria-pressed={horizontal} title="Зеркало слева / справа · H" onClick={() => setHorizontal(h => !h)}><FlipHorizontal2 size={19} aria-hidden="true" /><span>Слева / справа</span></button><button data-symmetry="vertical" aria-pressed={vertical} title="Зеркало сверху / снизу · V" onClick={() => setVertical(v => !v)}><FlipVertical2 size={19} aria-hidden="true" /><span>Сверху / снизу</span></button></div>
        </section>
        <section className="layers-section dock-panel" id="layers-panel" aria-labelledby="layers-title">
          <div className="section-heading"><h2 id="layers-title">Слои <span>{drawing.layers.length} / {MAX_LAYERS}</span></h2><button className="add-layer" data-action="add-layer" onClick={addLayer} disabled={drawing.layers.length >= MAX_LAYERS} title={drawing.layers.length >= MAX_LAYERS ? 'Максимум 8 слоёв' : 'Добавить слой'}><Plus size={17} /><span>Добавить</span></button></div>
          <div className="layer-list" data-layers role="group" aria-label="Слои сверху вниз">
            {[...drawing.layers].reverse().map(layer => <LayerRow key={layer.id} layer={layer} selected={drawing.activeId === layer.id} select={() => selectLayer(layer.id)} toggle={() => changeLayer(next => { const l = next.layers.find(l => l.id === layer.id)!; l.visible = !l.visible })} />)}
          </div>
          <div className="layer-actions" role="group" aria-label="Действия с выбранным слоем">
            <button className="icon-button" aria-label="Переместить слой выше" data-action="layer-up" title="Переместить выше" disabled={activeIndex === drawing.layers.length - 1} onClick={() => reorder(1)}><ArrowUp size={19} /></button>
            <button className="icon-button" aria-label="Переместить слой ниже" data-action="layer-down" title="Переместить ниже" disabled={activeIndex === 0} onClick={() => reorder(-1)}><ArrowDown size={19} /></button>
            <button className="merge-button" aria-label="Объединить с нижним слоем" data-action="merge-layer" disabled={!canMerge} title={canMerge ? 'Объединить с нижним слоем' : 'Для объединения нужны два видимых соседних слоя'} onClick={merge}><Layers2 size={17} /><span>Объединить</span></button>
            <button className="icon-button" aria-label="Удалить слой" data-action="delete-layer" title="Удалить выбранный слой · можно отменить" disabled={drawing.layers.length === 1} onClick={removeLayer}><Trash2 size={17} /></button>
          </div>
          {!activeLayer.visible && <p className="layer-note">Выбранный слой скрыт. Включите его, чтобы рисовать.</p>}
        </section>
        <section className="preview-section dock-panel" id="preview-panel" aria-labelledby="preview-title">
          <div className="section-heading"><h2 id="preview-title">Предпросмотр</h2></div>
          <div className="preview-grid">
            <figure><div className="preview-light"><PixelImage pixels={pixels} label="Стикер на светлом фоне" /></div><figcaption>Светлый</figcaption></figure>
            <figure><div className="preview-dark"><PixelImage pixels={pixels} label="Стикер на тёмном фоне" /></div><figcaption>Тёмный</figcaption></figure>
          </div>
        </section>
      </aside>
    </main>
    <div className="notice" role="status" aria-live="polite">{notice}</div>
    <details className="keyboard-help"><summary>Клавиатура и жесты</summary><dl>
      <div><dt>B / E / G / I</dt><dd>Карандаш / ластик / заливка / пипетка</dd></div>
      <div><dt>H / V</dt><dd>Симметрия</dd></div>
      <div><dt>Ctrl / ⌘ Z</dt><dd>{locale === 'en' ? 'Undo · add Shift to redo' : 'Отменить · с Shift повторить'}</dd></div>
      <div><dt>+ / − / 0</dt><dd>Увеличить / уменьшить / уместить</dd></div>
      <div><dt>Стрелки, пробел</dt><dd>Курсор и рисование на холсте</dd></div>
      <div><dt>Два пальца</dt><dd>Масштаб и перемещение</dd></div>
      <div><dt>Alt + сдвиг</dt><dd>Перемещение мышью</dd></div>
      <div><dt>Ctrl + колесо</dt><dd>Масштаб мышью</dd></div>
    </dl><p>История: 60 действий до закрытия вкладки.</p></details>
    <dialog ref={dialogRef} className="templates-dialog" aria-labelledby="templates-title">
      <div className="dialog-heading"><h2 id="templates-title">Начать с шаблона</h2><button className="icon-button" aria-label="Закрыть шаблоны" onClick={() => dialogRef.current?.close()}><X size={21} /></button></div>
      <p>Три слоя в каждом. Предыдущий рисунок можно вернуть отменой.</p>
      <div className="template-grid">{templates.map((kind, index) => <button key={kind} data-template={kind} onClick={() => loadTemplate(kind)}><div>{kind === 'empty' ? <Plus size={30} /> : <PixelImage pixels={composite(templateDrawings[index].layers)} label={templateNames[kind]} />}</div><span>{templateNames[kind]}</span></button>)}</div>
      <button className="reset-template" onClick={() => { dialogRef.current?.close(); canvasRef.current?.focus() }}><RotateCcw size={16} />Продолжить рисунок</button>
    </dialog>
    {lens && <Magnifier lens={lens} pixels={pixels} />}
  </div>
}

function LayerRow({ layer, selected, select, toggle }: { layer: Layer; selected: boolean; select: () => void; toggle: () => void }) {
  const locale = useLocale()
  const name = displayName(layer)
  return <div className={`layer-row ${selected ? 'is-selected' : ''} ${layer.visible ? '' : 'is-hidden'}`} data-layer-id={layer.id} data-visible={layer.visible} data-selected={selected}>
    <button className="layer-select" data-localize={false} aria-pressed={selected} onClick={select} aria-label={locale === 'en' ? `Select layer ${name}` : `Выбрать слой ${name}`}><PixelImage pixels={layer.pixels} localize={false} label={locale === 'en' ? `Layer thumbnail ${name}` : `Миниатюра слоя ${name}`} /><span data-localize={false}>{name}</span></button>
    <button className="icon-button" data-localize={false} data-action="toggle-layer" aria-label={locale === 'en' ? `${layer.visible ? 'Hide' : 'Show'} layer ${name}` : `${layer.visible ? 'Скрыть' : 'Показать'} слой ${name}`} aria-pressed={layer.visible} onClick={toggle}>{layer.visible ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}</button>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
