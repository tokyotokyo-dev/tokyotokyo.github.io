/** @jsxImportSource ../shared/localized */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Preferences, t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { downloadBlob } from '../shared/experience'
import { CLEAN, PRESETS, paintOverlays, processPixels, type Settings } from './effects'
import { decodePhoto, type Photo } from './image'
import '../shared/independent.css'
import './style.css'

const DEMO_URL = new URL('./assets/chicago.jpg', import.meta.url).href
type NumberKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings]

function Slider({ name, label, value, max = 100, min = 0, unit = '%', onChange }: {
  name: NumberKey; label: string; value: number; max?: number; min?: number; unit?: string; onChange: (name: NumberKey, value: number) => void
}) {
  return <div className="slider-control">
    <div className="slider-label"><label htmlFor={`effect-${name}`}>{label}</label><output htmlFor={`effect-${name}`}>{value}<span>{unit}</span></output></div>
    <input id={`effect-${name}`} type="range" min={min} max={max} value={value} onChange={event => onChange(name, Number(event.target.value))} aria-valuetext={`${value} ${unit}`} />
  </div>
}

function EffectGroup({ id, title, summary, open, disabled, children }: {
  id: string; title: string; summary: string; open: boolean; disabled: boolean; children: ReactNode
}) {
  return <section className="effect-group" hidden={!open}>
    <h3><span>{title}</span><span className="effect-summary">{summary}</span></h3>
    <fieldset id={`tools-${id}`} hidden={!open} disabled={disabled}><legend className="visually-hidden">{title}</legend>{children}</fieldset>
  </section>
}

function PresetPreview({ photo, settings }: { photo: Photo | null; settings: Settings }) {
  const preview = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!photo || !preview.current) return
    const scale = 160 / Math.max(photo.pixels.width, photo.pixels.height)
    const width = Math.max(1, Math.round(photo.pixels.width * scale))
    const height = Math.max(1, Math.round(photo.pixels.height * scale))
    preview.current.width = width; preview.current.height = height
    const context = preview.current.getContext('2d')
    if (!context) return
    const sample = context.createImageData(width, height)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const sourceIndex = (Math.min(photo.pixels.height - 1, Math.floor(y / scale)) * photo.pixels.width + Math.min(photo.pixels.width - 1, Math.floor(x / scale))) * 4
      sample.data.set(photo.pixels.data.subarray(sourceIndex, sourceIndex + 4), (y * width + x) * 4)
    }
    const small = { ...settings, rgb: settings.rgb * scale, pixel: Math.max(1, Math.round(settings.pixel * scale)) }
    context.putImageData(processPixels(sample, small), 0, 0)
    context.save()
    context.scale(scale, scale)
    paintOverlays(context, photo.pixels.width, photo.pixels.height, settings)
    context.restore()
  }, [photo, settings])
  return <canvas ref={preview} width="160" height="100" aria-hidden="true" />
}

function App() {
  const locale = useLocale()
  useEffect(() => { document.title = t('Glitch Studio') }, [locale])
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [processed, setProcessed] = useState<ImageData | null>(null)
  const [settings, setSettings] = useState<Settings>({ ...PRESETS[1].settings })
  const [preset, setPreset] = useState('rgb')
  const [loading, setLoading] = useState(true)
  const [rendering, setRendering] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [before, setBefore] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [quality, setQuality] = useState(92)
  const [openGroup, setOpenGroup] = useState('rgb')
  const [inspector, setInspector] = useState<'effects' | 'presets'>('effects')
  const canvas = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const inspectorBody = useRef<HTMLDivElement>(null)
  const loadId = useRef(0)
  const mounted = useRef(true)
  const comparePointer = useRef<number | null>(null)
  const renderRequest = useRef<((next: Settings) => void) | null>(null)

  useEffect(() => { if (inspector === 'effects') inspectorBody.current?.scrollTo({ top: 0 }) }, [inspector, openGroup])

  useEffect(() => {
    mounted.current = true
    const id = ++loadId.current
    void (async () => {
      try {
        const response = await fetch(DEMO_URL)
        if (!response.ok) throw new Error('Не удалось открыть пример. Загрузите фото с устройства.')
        const demo = await decodePhoto(await response.blob(), 'Chicago.jpg', true)
        if (mounted.current && id === loadId.current) { setPhoto(demo); setError('') }
      } catch {
        if (mounted.current && id === loadId.current) { setError('Не удалось открыть пример. Загрузите фото с устройства.'); setRendering(false) }
      } finally { if (mounted.current && id === loadId.current) setLoading(false) }
    })()
    return () => { mounted.current = false; loadId.current++ }
  }, [])

  useEffect(() => {
    if (!photo) return
    let disposed = false
    let busy = false
    let revision = 0
    let desired = { settings, revision }
    let worker: Worker | null = null
    let fallbackFrame = 0
    setProcessed(null)
    const complete = (pixels: ImageData, resultRevision: number) => {
      if (disposed) return
      busy = false
      if (resultRevision === desired.revision) { setProcessed(pixels); setRendering(false) }
      else send()
    }
    const fallback = () => {
      const task = desired
      fallbackFrame = requestAnimationFrame(() => {
        if (disposed) return
        try {
          let pixels = processPixels(photo.pixels, task.settings)
          if (task.settings.matrix > 0 || task.settings.date) {
            const surface = document.createElement('canvas')
            surface.width = pixels.width; surface.height = pixels.height
            const ctx = surface.getContext('2d')
            if (!ctx) throw new Error('Canvas unavailable')
            ctx.putImageData(pixels, 0, 0)
            paintOverlays(ctx, pixels.width, pixels.height, task.settings)
            pixels = ctx.getImageData(0, 0, pixels.width, pixels.height)
          }
          complete(pixels, task.revision)
        } catch { busy = false; setRendering(false); setError('Не удалось обработать фото. Уменьшите его и загрузите снова.') }
      })
    }
    const send = () => {
      if (disposed || busy) return
      busy = true
      if (worker) worker.postMessage({ type: 'render', ...desired })
      else fallback()
    }
    const disableWorker = () => { worker?.terminate(); worker = null; busy = false; send() }
    try {
      worker = new Worker(new URL('./processor.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<{ type: 'result' | 'error'; pixels: ImageData; revision: number }>) => {
        if (event.data.type === 'error') { disableWorker(); return }
        complete(event.data.pixels, event.data.revision)
      }
      worker.onerror = event => { event.preventDefault(); disableWorker() }
      const copy = new ImageData(new Uint8ClampedArray(photo.pixels.data), photo.pixels.width, photo.pixels.height)
      worker.postMessage({ type: 'source', pixels: copy }, [copy.data.buffer])
    } catch { worker?.terminate(); worker = null }
    renderRequest.current = next => {
      desired = { settings: next, revision: ++revision }
      setRendering(true)
      send()
    }
    renderRequest.current(settings)
    return () => { disposed = true; worker?.terminate(); cancelAnimationFrame(fallbackFrame); renderRequest.current = null }
    // A source owns its worker; settings are sent through renderRequest below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo])

  useEffect(() => { renderRequest.current?.(settings) }, [settings])

  useLayoutEffect(() => {
    const view = canvas.current
    if (!view || !photo) return
    const pixels = before || !processed ? photo.pixels : processed
    if (view.width !== pixels.width) view.width = pixels.width
    if (view.height !== pixels.height) view.height = pixels.height
    view.getContext('2d')?.putImageData(pixels, 0, 0)
  }, [photo, processed, before])

  useEffect(() => {
    const release = () => { comparePointer.current = null; setBefore(false) }
    const visibility = () => { if (document.hidden) release() }
    window.addEventListener('blur', release)
    document.addEventListener('visibilitychange', visibility)
    return () => { window.removeEventListener('blur', release); document.removeEventListener('visibilitychange', visibility) }
  }, [])

  async function loadFile(file: File) {
    const id = ++loadId.current
    setError(''); setNotice(''); setLoading(true); setBefore(false)
    try {
      if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Выберите JPEG, PNG или WebP. Этот формат не поддерживается.')
      const next = await decodePhoto(file, file.name)
      if (!mounted.current || id !== loadId.current) return
      setRendering(true); setPhoto(next); setSettings({ ...CLEAN }); setPreset('original')
    } catch (reason) {
      if (mounted.current && id === loadId.current) setError(reason instanceof Error ? reason.message : 'Не удалось открыть файл. Выберите другое фото.')
    } finally { if (mounted.current && id === loadId.current) setLoading(false) }
  }

  const adjust = (name: NumberKey, value: number) => {
    setRendering(true); setSettings(previous => ({ ...previous, [name]: value })); setPreset(''); setNotice('')
  }
  const reset = () => { setRendering(true); setSettings({ ...CLEAN }); setPreset('original'); setBefore(false); setNotice(''); setError('') }
  const holdPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || !photo || comparePointer.current !== null) return
    event.preventDefault()
    comparePointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    setBefore(true)
  }
  const releasePointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (comparePointer.current !== event.pointerId) return
    comparePointer.current = null
    setBefore(false)
  }
  const compareKey = (event: KeyboardEvent<HTMLButtonElement>, pressed: boolean) => {
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setBefore(pressed) }
    if (event.key === 'Escape') setBefore(false)
  }

  async function exportImage() {
    if (!processed || rendering || loading) return
    setExporting(true); setError(''); setNotice('')
    try {
      const surface = document.createElement('canvas')
      surface.width = processed.width; surface.height = processed.height
      const context = surface.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      context.putImageData(processed, 0, 0)
      if (format === 'jpeg') {
        context.globalCompositeOperation = 'destination-over'
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, surface.width, surface.height)
      }
      const blob = await new Promise<Blob | null>(resolve => surface.toBlob(resolve, `image/${format}`, quality / 100))
      if (!blob) throw new Error('Export unavailable')
      const stem = (photo?.name ?? 'photo').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 64) || 'photo'
      downloadBlob(blob, `${stem}-glitch.${format === 'jpeg' ? 'jpg' : 'png'}`)
      setNotice('Файл готов к скачиванию.')
    } catch { setError('Не удалось сохранить изображение. Попробуйте PNG или откройте приложение в браузере.') }
    finally { if (mounted.current) setExporting(false) }
  }

  const width = photo?.pixels.width ?? 1600
  const height = photo?.pixels.height ?? 1067
  const locked = !photo || loading

  return <div className="glitch-app" data-app="glitch">
    <header className="studio-header">
      <a className="gallery-link" href="/">Галерея</a>
      <h1>Glitch Studio</h1>
      <button className="upload-button" aria-describedby="upload-help" onClick={() => input.current?.click()} disabled={loading}>Открыть фото</button>
      <Preferences />
    </header>
    <input ref={input} id="photo-upload" className="file-input" tabIndex={-1} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-label="Загрузить фото" aria-describedby="upload-help" onChange={event => { const file = event.target.files?.[0]; if (file) void loadFile(file); event.target.value = '' }} />

    <main className="editor-layout">
      <section className="workspace" aria-label="Предпросмотр фото">
        <div className="photo-meta"><span className="photo-name" data-localize={false} title={photo?.name}>{photo ? photo.name : t('Фото')}</span><span>{photo ? `${width} × ${height} px` : loading ? 'Загрузка…' : ''}</span></div>
        <div className={`preview-stage${dragging ? ' is-dragging' : ''}`} data-before={before} data-rendering={rendering} aria-busy={loading || rendering}
          onDragEnter={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true) } }}
          onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' } }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
          onDrop={event => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) void loadFile(file) }}>
          <canvas ref={canvas} id="photo-preview" width={width} height={height} role="img" aria-label={before ? 'Оригинальное фото' : 'Фото с выбранными эффектами'} style={{ aspectRatio: `${width} / ${height}` }} />
          {!photo && <div className="empty-preview"><p>{loading ? 'Открываем пример…' : 'Выберите фото для обработки'}</p>{!loading && <button onClick={() => input.current?.click()}>Открыть фото</button>}</div>}
          {dragging && <div className="drop-message">Отпустите фото здесь</div>}
          {before && <span className="preview-state" aria-hidden="true">Оригинал</span>}
        </div>
        <div className="preview-tools">
          <button id="compare-before" className="compare-button" disabled={locked} aria-pressed={before} aria-describedby="compare-help" onPointerDown={holdPointer} onPointerUp={releasePointer} onPointerCancel={releasePointer} onLostPointerCapture={() => { comparePointer.current = null; setBefore(false) }} onKeyDown={event => compareKey(event, true)} onKeyUp={event => compareKey(event, false)} onBlur={() => setBefore(false)}>Удерживать «до»</button>
          <span id="compare-help">{loading ? 'Открываем фото…' : rendering ? 'Обработка…' : 'Фото остаётся на устройстве'}</span>
        </div>
        <div className="workspace-status">
          {photo?.demo && <p className="photo-credit">Фото: <a href="https://unsplash.com/@peterlaster" target="_blank" rel="noreferrer">Pedro Lastra</a> / <a href="https://unsplash.com/photos/Nyvq2juw4_o" target="_blank" rel="noreferrer">Unsplash</a></p>}
          {photo?.reduced && <p className="size-notice" role="status">Уменьшено с {photo.originalWidth} × {photo.originalHeight} до {width} × {height} {locale === 'en' ? 'px for processing. The download uses this size.' : 'px для обработки. Скачивание в этом размере.'}</p>}
          {error && <p className="error-message" role="alert">{error}</p>}
          {notice && <p className="export-notice" role="status">{notice}</p>}
        </div>
      </section>

      <aside className="settings" aria-label="Настройки эффектов">
        <div className="inspector-toolbar" role="group" aria-label="Настройки эффектов">
          <button id="inspector-effects" aria-pressed={inspector === 'effects'} aria-controls="effects-panel" onClick={() => setInspector('effects')}>Эффекты</button>
          <button id="inspector-presets" aria-pressed={inspector === 'presets'} aria-controls="presets-panel" onClick={() => setInspector('presets')}>Пресеты</button>
          <button id="reset-effects" className="text-button" onClick={reset} disabled={locked}>Сбросить</button>
        </div>
        <div className="inspector-body" ref={inspectorBody}>
        <section id="presets-panel" hidden={inspector !== 'presets'} aria-labelledby="inspector-presets">
          <h2 className="visually-hidden">Пресеты</h2>
          <div className="presets" role="group" aria-label="Пресеты">
            {PRESETS.map(item => <button key={item.id} id={`preset-${item.id}`} disabled={locked} aria-pressed={preset === item.id} onClick={() => { setRendering(true); setSettings({ ...item.settings }); setPreset(item.id); if (['rgb', 'vhs', 'pixel', 'matrix'].includes(item.id)) setOpenGroup(item.id); setNotice(''); setBefore(false) }}><PresetPreview photo={photo} settings={item.settings} /><span>{item.name}</span></button>)}
          </div>
        </section>
        <section id="effects-panel" hidden={inspector !== 'effects'} aria-labelledby="inspector-effects">
        <h2 className="visually-hidden">Эффекты</h2>
        <div className="effect-tabs" role="group" aria-label="Эффекты">
          {[
            { id: 'rgb', name: 'RGB', title: 'RGB-сдвиг' },
            { id: 'vhs', name: 'VHS', title: 'VHS' },
            { id: 'pixel', name: 'Пиксели', title: 'Пикселизация' },
            { id: 'matrix', name: 'Матрица', title: 'Матричный код' },
          ].map(tool => <button key={tool.id} id={`group-${tool.id}`} disabled={locked} aria-label={tool.title} aria-expanded={openGroup === tool.id} aria-controls={`tools-${tool.id}`} onClick={() => setOpenGroup(tool.id)}>{tool.name}</button>)}
        </div>
        <EffectGroup id="rgb" title="RGB-сдвиг" summary={settings.rgb ? `${settings.rgb} px` : 'Выкл.'} open={openGroup === 'rgb'} disabled={locked}>
          <Slider name="rgb" label="Сила" value={settings.rgb} max={40} unit="px" onChange={adjust} />
          <Slider name="direction" label="Направление" value={settings.direction} max={360} unit="°" onChange={adjust} />
        </EffectGroup>
        <EffectGroup id="vhs" title="VHS" summary={settings.grain || settings.scanlines || settings.warp || settings.date ? 'Включён' : 'Выкл.'} open={openGroup === 'vhs'} disabled={locked}>
          <Slider name="grain" label="Зерно" value={settings.grain} onChange={adjust} />
          <Slider name="scanlines" label="Строки" value={settings.scanlines} onChange={adjust} />
          <Slider name="warp" label="Искажение" value={settings.warp} onChange={adjust} />
          <label className="date-toggle"><input id="effect-date" type="checkbox" checked={settings.date} onChange={event => { setRendering(true); setSettings(current => ({ ...current, date: event.target.checked })); setPreset('') }} /><span>Дата на фото</span></label>
          {settings.date && <label className="date-field" htmlFor="effect-dateValue">Дата<input type="date" id="effect-dateValue" min="1900-01-01" max="2099-12-31" value={settings.dateValue} onChange={event => { setRendering(true); setSettings(current => ({ ...current, dateValue: event.target.value })); setPreset('') }} /></label>}
        </EffectGroup>
        <EffectGroup id="pixel" title="Пикселизация" summary={settings.pixel > 1 ? `${settings.pixel} px` : 'Выкл.'} open={openGroup === 'pixel'} disabled={locked}>
          <Slider name="pixel" label="Размер ячейки" value={settings.pixel} min={1} max={60} unit="px" onChange={adjust} />
        </EffectGroup>
        <EffectGroup id="matrix" title="Матричный код" summary={settings.matrix && settings.opacity ? `${settings.matrix}%` : 'Выкл.'} open={openGroup === 'matrix'} disabled={locked}>
          <Slider name="matrix" label="Плотность" value={settings.matrix} onChange={adjust} />
          <Slider name="opacity" label="Непрозрачность" value={settings.opacity} onChange={adjust} />
        </EffectGroup>
        </section>
        </div>
        <section className="export-section" aria-labelledby="export-title">
          <h2 id="export-title" className="visually-hidden">Скачать фото</h2>
          <div className="export-actions">
          <div className="format-control" role="group" aria-label="Формат изображения">
            <button id="format-png" aria-pressed={format === 'png'} onClick={() => setFormat('png')}>PNG</button>
            <button id="format-jpeg" aria-pressed={format === 'jpeg'} onClick={() => setFormat('jpeg')}>JPEG</button>
          </div>
          <button id="download-photo" className="download-button" disabled={locked || rendering || exporting || !processed} onClick={() => void exportImage()}>{exporting ? 'Подготовка…' : `Скачать ${format.toUpperCase()}`}</button>
          </div>
          {format === 'jpeg' && <div className="slider-control"><div className="slider-label"><label htmlFor="jpeg-quality">Качество JPEG</label><output>{quality}<span>%</span></output></div><input id="jpeg-quality" type="range" min="50" max="100" value={quality} onChange={event => setQuality(Number(event.target.value))} /></div>}
          <p className="export-size">{photo ? `${width} × ${height} px` : 'Сначала откройте фото'}{format === 'jpeg' && ' · белый фон для прозрачности'}</p>
          <p className="upload-help" id="upload-help">JPEG, PNG, WebP · до 24 МБ</p>
        </section>
      </aside>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
