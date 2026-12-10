/** @jsxImportSource ../shared/localized */
import { StrictMode, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { Check, ChevronDown, Download, Pause, Play, Share2 } from '../shared/icons'
import { AppHeader, downloadBlob, haptic, useAnimation } from '../shared/experience'
import { Sequencer, renderWav } from './audio'
import { HARMONIES, TRACKS, decodePattern, encodePattern, generatePattern, initialPattern, validatePattern, type Pattern, type Track } from './pattern'
import '../shared/independent.css'
import './style.css'

const STORAGE_KEY = 'portfolio:lofi-lab:v1'
function loadPattern(): { pattern: Pattern; message: string } {
  const shared = decodePattern(location.hash)
  if (shared) return { pattern: shared, message: 'Паттерн загружен из ссылки' }
  let saved: Pattern | null = null
  try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) saved = validatePattern(JSON.parse(raw)) } catch { /* Unavailable storage does not prevent playing. */ }
  return { pattern: saved ?? initialPattern(), message: location.hash.startsWith('#lofi=') ? 'Ссылка повреждена. Открыт локальный паттерн.' : '' }
}

type Status = 'idle' | 'starting' | 'playing' | 'paused'
const boot = loadPattern()
const visibleStepCount = () => window.innerWidth < 600 ? 4 : window.innerWidth < 1100 ? 8 : 16

function App() {
  const locale = useLocale()
  const [bankSize, setBankSize] = useState(visibleStepCount)
  const [bank, setBank] = useState(0)
  const [focusedStep, setFocusedStep] = useState<{ track: Track; index: number } | null>(null)
  const [mixerOpen, setMixerOpen] = useState(() => window.innerWidth >= 1100)
  const [pattern, setPattern] = useState<Pattern>(boot.pattern)
  const [status, setStatus] = useState<Status>('idle')
  const [step, setStep] = useState(-1)
  const [notice, setNotice] = useState(boot.message)
  const [storageOk, setStorageOk] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [shareLink, setShareLink] = useState('')
  const [copied, setCopied] = useState(false)
  const engine = useRef<Sequencer | null>(null)
  const latest = useRef(pattern)
  const statusRef = useRef(status)
  const progress = useRef<HTMLProgressElement>(null)
  const previousStep = useRef(-1)
  const alive = useRef(true)
  const shareRequest = useRef(0)
  const playRequest = useRef(0)
  latest.current = pattern; statusRef.current = status

  useEffect(() => {
    const resize = () => {
      const nextSize = visibleStepCount()
      if (nextSize === bankSize) return
      const anchor = focusedStep?.index ?? bank * bankSize
      setBankSize(nextSize)
      setBank(Math.floor(anchor / nextSize))
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [bankSize, bank, focusedStep])

  useEffect(() => {
    if (!focusedStep) return
    document.querySelector<HTMLButtonElement>(`[data-testid="step-${focusedStep.track}-${focusedStep.index + 1}"]`)?.focus()
  }, [focusedStep, bank])

  useEffect(() => {
    alive.current = true
    const sequencer = new Sequencer(latest.current, () => {
      playRequest.current++
      if (alive.current) { setStatus('paused'); setStep(-1) }
    })
    engine.current = sequencer
    const hide = () => {
      if (document.hidden) { sequencer.stop(); setNotice('Пауза: приложение в фоне') }
    }
    const pageHide = () => sequencer.stop()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', pageHide)
    const restore = () => {
      const restored = decodePattern(location.hash)
      if (restored) { sequencer.stop(); setPattern(restored); setShareLink(''); setNotice('Паттерн загружен из ссылки') }
      else if (location.hash.startsWith('#lofi=')) setNotice('Ссылка повреждена. Текущий паттерн сохранён.')
    }
    window.addEventListener('hashchange', restore)
    return () => {
      alive.current = false; sequencer.stop(false); engine.current = null
      document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', pageHide); window.removeEventListener('hashchange', restore)
    }
  }, [])

  useEffect(() => {
    engine.current?.update(pattern)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pattern)); setStorageOk(true) } catch { setStorageOk(false) }
    setShareLink(''); setCopied(false); shareRequest.current++
    // A previously shared URL must not silently restore an older edit on reload.
    if (location.hash.startsWith('#lofi=')) history.replaceState(null, '', `${location.pathname}${location.search}#lofi=${encodePattern(pattern)}`)
  }, [pattern])

  const noteCount = TRACKS.reduce((count, track) => count + pattern.steps[track.id].filter(Boolean).length, 0)

  useAnimation(() => {
    const current = engine.current?.visual()
    const activeStep = current?.step ?? -1
    if (activeStep !== previousStep.current) {
      previousStep.current = activeStep; setStep(activeStep)
      if (activeStep >= 0 && current?.kick && latest.current.haptics) haptic('soft')
    }
    if (progress.current) progress.current.value = current?.progress ?? 0
  })

  function update<K extends keyof Pattern>(key: K, value: Pattern[K]) {
    setPattern(previous => ({ ...previous, [key]: value }))
  }
  function toggleStep(track: Track, index: number) {
    setPattern(previous => ({ ...previous, steps: { ...previous.steps, [track]: previous.steps[track].map((value, stepIndex) => stepIndex === index ? !value : value) } }))
    if (pattern.haptics) haptic('light')
  }
  function navigateStep(event: KeyboardEvent<HTMLButtonElement>, track: Track, index: number) {
    const row = TRACKS.findIndex(item => item.id === track)
    let nextRow = row, nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = Math.min(15, index + 1)
    else if (event.key === 'ArrowLeft') nextIndex = Math.max(0, index - 1)
    else if (event.key === 'ArrowDown') nextRow = Math.min(TRACKS.length - 1, row + 1)
    else if (event.key === 'ArrowUp') nextRow = Math.max(0, row - 1)
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = 15
    else return
    event.preventDefault()
    setBank(Math.floor(nextIndex / bankSize))
    setFocusedStep({ track: TRACKS[nextRow].id, index: nextIndex })
  }
  async function togglePlay() {
    const sequencer = engine.current
    if (!sequencer) return
    const request = ++playRequest.current
    if (statusRef.current === 'playing' || statusRef.current === 'starting') { sequencer.stop(); setNotice(''); return }
    setStatus('starting'); statusRef.current = 'starting'; setNotice('')
    try {
      const started = await sequencer.start()
      if (alive.current && request === playRequest.current) setStatus(started ? 'playing' : 'paused')
    } catch {
      if (alive.current && request === playRequest.current) { sequencer.stop(); setNotice('Звук недоступен. Нажмите «Играть», чтобы повторить.') }
    }
  }
  async function exportWav() {
    if (exporting) return
    const snapshot = structuredClone(pattern)
    setExporting(true); setNotice('Рендер WAV…')
    try {
      const blob = await renderWav(snapshot)
      if (!alive.current) return
      downloadBlob(blob, `lofi-lab-${snapshot.tempo}bpm.wav`)
      setNotice('WAV готов: 2 такта и затухание')
    } catch { if (alive.current) setNotice('Не удалось создать WAV. Повторите экспорт.') }
    finally { if (alive.current) setExporting(false) }
  }
  async function share() {
    const request = ++shareRequest.current
    const url = new URL(location.href)
    url.hash = `lofi=${encodePattern(pattern)}`
    history.replaceState(null, '', url)
    setShareLink(url.href); setCopied(false)
    try {
      await navigator.clipboard.writeText(url.href)
      if (alive.current && request === shareRequest.current) { setCopied(true); setNotice('Ссылка скопирована') }
    } catch { if (alive.current && request === shareRequest.current) setNotice('Выделите и скопируйте ссылку ниже') }
  }
  const playing = status === 'playing' || status === 'starting'

  return <main className="lofi-app" data-app="lofi" data-stepcount="16" data-status={status} data-current-step={step} data-audio-state={engine.current?.audioState ?? 'closed'} data-scheduled-count={engine.current?.pending ?? 0}>
    <AppHeader title="Lo-fi Lab" />

    <div className="machine">
      <section className="transport" aria-label="Воспроизведение и ритм">
        <button className="play-button" type="button" onClick={() => void togglePlay()} aria-pressed={playing} data-testid="play">
          {playing ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
          <span>{status === 'starting' ? 'Отмена' : status === 'playing' ? 'Пауза' : 'Играть'}</span>
        </button>
        <label className="slider-control tempo-control"><span>Темп <output>{pattern.tempo} bpm</output></span><input aria-label="Темп" type="range" min="55" max="120" value={pattern.tempo} onChange={event => update('tempo', Number(event.target.value))} /></label>
        <label className="slider-control swing-control"><span>Swing <output>{pattern.swing}%</output></span><input aria-label="Swing" type="range" min="0" max="60" value={pattern.swing} onChange={event => update('swing', Number(event.target.value))} /></label>
        <div className="monitor" role="group" aria-label="Монитор секвенсора">
          <div className="monitor-copy"><span className="transport-status" data-testid="play-status">{status === 'playing' ? 'Играет' : status === 'starting' ? 'Запуск звука…' : status === 'paused' ? 'Пауза' : 'Готов'}</span><output aria-label="Позиция в такте">{step < 0 ? '·' : step + 1} / 16</output></div>
          <progress ref={progress} max="1" value="0" aria-label="Позиция в такте" />
        </div>
      </section>

      <section className="sequencer" aria-labelledby="sequencer-title">
        <div className="pattern-toolbar"><h2 id="sequencer-title">Паттерн</h2><span className="pattern-note-count">{noteCount} {locale === 'en' ? 'notes' : 'нот'}</span><p className="edit-timing">{playing ? 'Правки → следующий такт' : ''}</p><button className="generate-button" type="button" data-testid="generate" onClick={() => { setPattern(generatePattern(pattern)); setNotice('Новый паттерн готов. Шаги можно менять.') }}>Новый бит</button></div>
        {bankSize < 16 && <div className="pattern-banks" role="group" aria-label="Паттерн">{Array.from({ length: 16 / bankSize }, (_, index) => <button type="button" key={index} data-testid={`bank-${index}`} aria-pressed={bank === index} className={step >= index * bankSize && step < (index + 1) * bankSize ? 'bank-playing' : ''} onClick={() => { setFocusedStep(null); setBank(index) }}>{index * bankSize + 1}–{(index + 1) * bankSize}</button>)}</div>}
        <div className="beat-ruler" aria-hidden="true"><span>{locale === 'en' ? 'Beat' : 'Доля'}</span><div style={{ gridTemplateColumns: `repeat(${bankSize / 4}, minmax(0, 1fr))` }}>{Array.from({ length: bankSize / 4 }, (_, index) => <span key={index}>{bank * bankSize / 4 + index + 1}</span>)}</div></div>
        <div className="step-ruler" aria-hidden="true"><span>{locale === 'en' ? 'Steps' : 'Шаги'}</span><div style={{ gridTemplateColumns: `repeat(${bankSize}, minmax(0, 1fr))` }}>{Array.from({ length: bankSize }, (_, index) => <span className={index > 0 && index % 4 === 0 ? 'beat-start' : ''} key={index}>{bank * bankSize + index + 1}</span>)}</div></div>
        <div className="tracks" data-testid="step-grid" data-bank-size={bankSize}>
          {TRACKS.map(track => {
            const hits = pattern.steps[track.id].filter(Boolean).length
            return <div className={`track track-${track.id}`} key={track.id} data-track={track.id}>
             <div className="track-name"><span className="track-title">{track.name}</span><span className="track-count" aria-hidden="true">{String(hits).padStart(2, '0')}</span></div>
             <div className="step-grid" role="group" aria-label={`${track.name}: 16 шагов`}>
               {pattern.steps[track.id].map((active, index) => <button key={index} type="button" hidden={Math.floor(index / bankSize) !== bank} className={`step${active ? ' is-active' : ''}${step === index ? ' is-current' : ''}${index > 0 && index % 4 === 0 ? ' beat-start' : ''}`} aria-label={`${track.name}, шаг ${index + 1}`} aria-pressed={active} onClick={() => toggleStep(track.id, index)} onKeyDown={event => navigateStep(event, track.id, index)} data-step={index + 1} data-testid={`step-${track.id}-${index + 1}`}><span className="step-mark" /><span className="sr-only">{index + 1}</span></button>)}
             </div>
           </div>
          })}
        </div>
      </section>

      <div className="lower-controls">
      <details className="mixer" open={mixerOpen} onToggle={event => setMixerOpen(event.currentTarget.open)}><summary><span>{locale === 'en' ? 'Mixer' : 'Микшер'}</span><ChevronDown size={16} aria-hidden="true" /></summary><div className="mixer-tracks">{TRACKS.map(track => <div className="mixer-track" key={track.id} data-mixer-track={track.id}>
        <label className="track-volume"><span>{track.name}</span><input type="range" min="0" max="100" step="1" aria-label={`Громкость ${track.name}`} value={Math.round(pattern.volumes[track.id] * 100)} onChange={event => update('volumes', { ...pattern.volumes, [track.id]: Number(event.target.value) / 100 })} /><output>{Math.round(pattern.volumes[track.id] * 100)}%</output></label>
        <button type="button" aria-pressed={pattern.muted[track.id]} title={`${locale === 'en' ? 'Mute' : 'Отключить'} ${t(track.name)}`} aria-label={`${locale === 'en' ? 'Mute' : 'Отключить'} ${t(track.name)}`} onClick={() => update('muted', { ...pattern.muted, [track.id]: !pattern.muted[track.id] })} data-testid={`mute-${track.id}`}>M</button>
        <button type="button" aria-pressed={pattern.solo[track.id]} title={`${locale === 'en' ? 'Solo' : 'Соло'} ${t(track.name)}`} aria-label={`${locale === 'en' ? 'Solo' : 'Соло'} ${t(track.name)}`} onClick={() => update('solo', { ...pattern.solo, [track.id]: !pattern.solo[track.id] })} data-testid={`solo-${track.id}`}>S</button>
      </div>)}</div></details>
      <section className="sound-settings" aria-labelledby="sound-title">
        <div className="harmony-control"><h2 id="sound-title" className="sr-only">Звук</h2><label htmlFor="harmony">Аккорды</label><div className="select-wrap"><select id="harmony" aria-label="Последовательность аккордов" value={pattern.harmony} onChange={event => update('harmony', event.target.value as Pattern['harmony'])}>{Object.entries(HARMONIES).map(([id, harmony]) => <option key={id} value={id}>{harmony.name}</option>)}</select><ChevronDown size={16} aria-hidden="true" /></div></div>
        <label className="slider-control ambience-control"><span>Дождь<output>{Math.round(pattern.rain * 100)}%</output></span><input type="range" min="0" max="100" value={Math.round(pattern.rain * 100)} aria-label="Громкость дождя" onChange={event => update('rain', Number(event.target.value) / 100)} /></label>
        <label className="slider-control ambience-control"><span>Виниловый шум<output>{Math.round(pattern.vinyl * 100)}%</output></span><input type="range" min="0" max="100" value={Math.round(pattern.vinyl * 100)} aria-label="Громкость винилового шума" onChange={event => update('vinyl', Number(event.target.value) / 100)} /></label>
      </section>
      </div>

      <section className="output-controls" aria-label="Сохранение и экспорт">
        <button className="haptics-button" type="button" aria-pressed={pattern.haptics} onClick={() => { update('haptics', !pattern.haptics); if (!pattern.haptics) haptic('light') }}><span className="switch" aria-hidden="true"><span /></span><span>Вибрация</span></button>
        <button className="reset-button" type="button" aria-label="Вернуть начальный паттерн" onClick={() => { engine.current?.stop(); setPattern(initialPattern()); setNotice('Начальный паттерн восстановлен') }}>Сброс</button>
        <button type="button" className="share-button" onClick={() => void share()} aria-label="Поделиться паттерном" data-testid="share">Ссылка</button>
        <button className="export-button" type="button" disabled={exporting} onClick={() => void exportWav()} data-testid="export"><Download size={17} aria-hidden="true" /><span>{exporting ? 'Рендер…' : 'Скачать WAV'}</span></button>
      </section>
      <p className="save-details">{storageOk ? 'Сохранено' : 'Хранилище недоступно. Сохраните ссылку.'}</p>
    </div>

    <p className="notice" role="status" aria-live="polite" data-testid="notice">{notice || (pattern.haptics ? 'Вибрация доступна в Telegram на поддерживаемых устройствах' : '')}</p>
    {shareLink && <section className="share-result" aria-label="Ссылка на паттерн"><label htmlFor="share-link">{copied ? 'Ссылка скопирована' : 'Ссылка на паттерн'}</label><div><input id="share-link" aria-label="Ссылка на паттерн" data-testid="share-link" value={shareLink} readOnly onFocus={event => event.currentTarget.select()} /><button type="button" onClick={() => void share()}>{copied ? <Check size={17} /> : <Share2 size={17} />}<span>{copied ? 'Ещё раз' : 'Копировать'}</span></button></div></section>}
  </main>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
