/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Preferences, t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ChevronFirst, Pause, Play, RotateCcw, Upload, Volume2 } from '../shared/icons'
import { haptic } from '../shared/experience'
import { TurntableEngine, type DeckId } from './engine'
import { BPM, REVOLUTION_SECONDS, waveform, type PadName } from './synth'
import '../shared/independent.css'
import './style.css'

const TAU = Math.PI * 2
const titles = ['Dust break', 'Night signal'] as const
const letters = ['A', 'B'] as const
const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
const time = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, '0')}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, '0')}`

type Drag = { pointerId: number; angle: number; position: number; at: number; ready: boolean }

function Deck({ id, engine, onError }: { id: DeckId; engine: TurntableEngine; onError: (message: string) => void }) {
  const letter = letters[id]
  const root = useRef<HTMLElement>(null)
  const record = useRef<SVGGElement>(null)
  const cursor = useRef<SVGLineElement>(null)
  const stamp = useRef<HTMLOutputElement>(null)
  const speed = useRef<HTMLOutputElement>(null)
  const seek = useRef<HTMLInputElement>(null)
  const wheel = useRef<HTMLDivElement>(null)
  const keyboardHeld = useRef(false)
  const drag = useRef<Drag | null>(null)
  const [name, setName] = useState<string>(titles[id])
  const [uploaded, setUploaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pitch, setPitch] = useState(0)
  const [tone, setTone] = useState(0)
  const [peaks, setPeaks] = useState(() => waveform(engine.samples[id]))
  const [playing, setPlaying] = useState(false)
  const [scratching, setScratching] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let frame = 0
    let wasPlaying = false
    let wasScratching = false
    const paint = () => {
      const deck = engine.decks[id]
      if (root.current) {
        const status = deck.scratching ? 'scratching' : deck.playing ? 'playing' : 'paused'
        root.current.dataset.status = status
        root.current.dataset.position = deck.position.toFixed(5)
        root.current.dataset.unwrapped = deck.unwrapped.toFixed(5)
        root.current.dataset.rate = deck.rate.toFixed(4)
        root.current.dataset.reverseFrames = String(deck.reverseFrames)
        root.current.dataset.energy = deck.energy.toFixed(6)
        root.current.dataset.gain = deck.gain.toFixed(6)
      }
      if (seek.current && document.activeElement !== seek.current) seek.current.value = String(deck.position / deck.duration * 1000)
      wheel.current?.setAttribute('aria-valuenow', deck.rate.toFixed(2))
      // While held, the record follows the hand directly. Its target is also
      // consumed by the audio reader; after release it follows audio position.
      const position = drag.current?.ready ? drag.current.position : deck.unwrapped
      record.current?.setAttribute('transform', `rotate(${position / REVOLUTION_SECONDS * 360} 150 150)`)
      const x = deck.position / deck.duration * 360
      cursor.current?.setAttribute('x1', String(x)); cursor.current?.setAttribute('x2', String(x))
      if (stamp.current) stamp.current.textContent = `${time(deck.position)} / ${time(deck.duration)}`
      if (speed.current) speed.current.textContent = `${deck.rate < 0 ? '← ' : ''}${Math.abs(deck.rate).toFixed(2)}×`
      if (wasPlaying !== deck.playing) { wasPlaying = deck.playing; setPlaying(deck.playing) }
      if (wasScratching !== deck.scratching) { wasScratching = deck.scratching; setScratching(deck.scratching) }
      if (document.hidden) { drag.current = null; return }
      frame = requestAnimationFrame(paint)
    }
    const resume = () => { if (!document.hidden) { cancelAnimationFrame(frame); frame = requestAnimationFrame(paint) } }
    frame = requestAnimationFrame(paint)
    document.addEventListener('visibilitychange', resume)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', resume); engine.endScratch(id) }
  }, [engine, id])

  const angleAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return Math.atan2(event.clientY - bounds.top - bounds.height / 2, event.clientX - bounds.left - bounds.width / 2)
  }

  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const state: Drag = { pointerId: event.pointerId, angle: angleAt(event), position: engine.decks[id].unwrapped, at: event.timeStamp, ready: false }
    drag.current = state
    void engine.beginScratch(id).then(() => {
      if (drag.current !== state) { engine.endScratch(id); return }
      state.position = engine.decks[id].unwrapped; state.ready = true
      haptic('light')
    }).catch(error => { drag.current = null; onError(error instanceof Error ? error.message : 'Не удалось включить аудио.') })
  }

  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || state.pointerId !== event.pointerId) return
    const angle = angleAt(event)
    const delta = Math.atan2(Math.sin(angle - state.angle), Math.cos(angle - state.angle))
    const elapsed = Math.max(.008, (event.timeStamp - state.at) / 1000)
    state.angle = angle; state.at = event.timeStamp
    if (!state.ready) return
    const distance = delta / TAU * REVOLUTION_SECONDS
    state.position += distance
    engine.scratch(id, state.position, Math.max(-8, Math.min(8, distance / elapsed)))
    record.current?.setAttribute('transform', `rotate(${state.position / REVOLUTION_SECONDS * 360} 150 150)`)
  }

  const end = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    engine.endScratch(id)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const run = (operation: () => Promise<void>) => { onError(''); void operation().catch(error => onError(error instanceof Error ? error.message : 'Не удалось прочитать аудио.')) }
  const changePitch = (value: number) => { setPitch(value); engine.setPitch(id, value) }
  const changeTone = (value: number) => { setTone(value); engine.setTone(id, value) }
  const toneName = tone < 0 ? 'Low pass' : tone > 0 ? 'High pass' : 'Открыт'

  return <section ref={root} className={`deck deck-${letter.toLowerCase()}`} aria-label={`Дека ${letter}`} data-deck={letter} data-status="paused" data-position="0" data-rate="0">
    <div className="deck-identity"><div className="deck-heading">
      <h2 aria-label={`Дека ${letter}`}><span>{letter}</span></h2>
    </div>
    <div className="track">
      <h3 title={name} data-track-name={letter} data-localize={false}>{name}</h3>
       <div className="track-detail"><span>{uploaded ? 'Свой файл · loop' : `${BPM} BPM · 4 такта`}</span><output ref={speed} className="speed" aria-label={`Скорость ${letter}`}>0.00×</output><span className="deck-state" role="status">{t(scratching ? 'Скретч' : playing ? 'Играет' : 'На паузе')}</span></div>
    </div></div>
    <div className="record-stage">
      <div ref={wheel} className="vinyl" role="slider" tabIndex={0} aria-label={`Скретч ${letter}: вращайте диск или нажимайте стрелки`} aria-valuemin={-8} aria-valuemax={8} aria-valuenow={scratching ? engine.decks[id].rate : playing ? 1 + pitch / 100 : 0} aria-valuetext={scratching ? 'Скретч' : playing ? 'Воспроизведение' : 'Пауза'} data-wheel={letter}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          keyboardHeld.current = true
          const direction = event.key === 'ArrowLeft' ? -1 : 1
          run(async () => { await engine.beginScratch(id); if (keyboardHeld.current) engine.scratch(id, engine.decks[id].unwrapped + direction * .14, direction); else engine.endScratch(id) })
        }} onKeyUp={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { keyboardHeld.current = false; engine.endScratch(id) } }} onBlur={() => { keyboardHeld.current = false; if (!drag.current) engine.endScratch(id) }}>
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <defs>
            <linearGradient id={`metal-${letter}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#737373" /><stop offset=".25" stopColor="#e1e1e1" /><stop offset=".42" stopColor="#797979" /><stop offset=".6" stopColor="#c0c0c0" /><stop offset=".8" stopColor="#737373" /><stop offset="1" stopColor="#d4d4d4" /></linearGradient>
            <radialGradient id={`vinyl-${letter}`}><stop offset="0" stopColor="#1c1c1c" /><stop offset=".42" stopColor="#0c0c0c" /><stop offset=".7" stopColor="#161616" /><stop offset="1" stopColor="#090909" /></radialGradient>
            <linearGradient id={`shine-${letter}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c5c5c5" stopOpacity=".16" /><stop offset=".45" stopColor="#c5c5c5" stopOpacity="0" /><stop offset="1" stopColor="#c5c5c5" stopOpacity=".1" /></linearGradient>
          </defs>
          <circle cx="150" cy="151" r="149" fill="#0c0c0c" />
          <circle cx="150" cy="150" r="148" fill={`url(#metal-${letter})`} />
          <circle cx="150" cy="150" r="143" fill="#303030" />
          {Array.from({ length: 120 }, (_, index) => <path key={index} d="M150 6v3" stroke={index % 4 ? '#9d9d9d' : '#e5e5e5'} strokeWidth={index % 4 ? 1.1 : 1.6} transform={`rotate(${index * 3} 150 150)`} />)}
          <circle cx="150" cy="150" r="138.5" fill="none" stroke="#777777" strokeWidth="1.1" />
          <g ref={record}>
            <circle cx="150" cy="150" r="136" fill={`url(#vinyl-${letter})`} />
            {Array.from({ length: 44 }, (_, index) => <circle key={index} cx="150" cy="150" r={51 + index * 1.91} fill="none" stroke={index % 7 === 0 ? '#434343' : '#303030'} strokeWidth={index % 7 === 0 ? .65 : .38} />)}
            <path d="M150 19v19" stroke="#e5e5e5" strokeWidth="2" />
            <circle cx="150" cy="150" r="46" className="record-label" />
            <circle cx="150" cy="150" r="42" fill="none" stroke="#141414" strokeOpacity=".35" strokeWidth=".5" />
            <text x="150" y="132" textAnchor="middle" className="record-letter">{letter}</text>
            <text x="150" y="177" textAnchor="middle" className="record-rpm">33⅓ RPM</text>
          </g>
          <path d="M64 45A136 136 0 0 1 117 18L139 100A51 51 0 0 0 119 111ZM183 282A136 136 0 0 0 236 255L181 189A51 51 0 0 1 162 199Z" fill={`url(#shine-${letter})`} />
          <circle cx="150" cy="150" r="6" fill="#0c0c0c" />
          <circle cx="150" cy="149" r="4" fill={`url(#metal-${letter})`} />
          <circle cx="149" cy="148" r="1.2" fill="#f3f3f3" />
        </svg>
      </div>
      <svg className="tonearm" viewBox="0 0 300 300" aria-hidden="true">
        <defs><linearGradient id={`arm-${letter}`}><stop stopColor="#686868" /><stop offset=".45" stopColor="#e4e4e4" /><stop offset=".7" stopColor="#b7b7b7" /><stop offset="1" stopColor="#7c7c7c" /></linearGradient></defs>
        <circle cx="277" cy="42" r="17" fill="#161616" />
        <circle cx="277" cy="42" r="13" fill={`url(#metal-${letter})`} />
        <circle cx="277" cy="42" r="8" fill="#5a5a5a" />
        <path d="M277 42L284 24" stroke="#171717" strokeWidth="15" />
        <path d="M277 42L284 24" stroke={`url(#arm-${letter})`} strokeWidth="10" />
        <path d="M277 42L257 105Q254 117 244 129L211 185" fill="none" stroke="#111111" strokeWidth="8" strokeLinecap="round" />
        <path d="M277 42L257 105Q254 117 244 129L211 185" fill="none" stroke={`url(#arm-${letter})`} strokeWidth="5" strokeLinecap="round" />
        <path d="M209 179l10 6-10 18-10-6z" fill="#d8d8d8" />
        <path d="M204 198l-3 6" stroke="#9e9e9e" strokeWidth="1.5" />
        <path d="M213 182l4-8" stroke="#d0d0d0" strokeWidth="2" />
        <circle cx="277" cy="42" r="3" fill="#dadada" />
      </svg>
    </div>
    <div className="waveform-wrap">
      <svg className="waveform" viewBox="0 0 360 56" preserveAspectRatio="none" aria-label={`Волна аудио ${letter}`} role="img" data-waveform={letter}>
        <path d={peaks.map((peak, i) => `M${i * 2 + 1},${28 - Math.max(1, peak * 26)}v${Math.max(2, peak * 52)}`).join('')} className="waveform-bars" />
        <line ref={cursor} x1="0" x2="0" y1="0" y2="56" className="playhead" />
      </svg>
      <input ref={seek} type="range" min="0" max="1000" defaultValue="0" aria-label={`Позиция ${letter}`} data-seek={letter} className="waveform-seek" onChange={event => engine.seek(id, Number(event.target.value) / 1000 * engine.decks[id].duration)} />
    </div>
    <div className="transport-row"><div className="time-row"><output ref={stamp} aria-label={`Время ${letter}`}>00:00 / 00:10</output></div><div className="transport">
      <button type="button" aria-label={`В начало ${letter}`} data-cue={letter} className="cue-button" onClick={() => engine.cue(id)}><ChevronFirst size={18} aria-hidden="true" /><span>Cue</span></button>
      <button type="button" aria-label={`${playing ? 'Пауза' : 'Играть'} ${letter}`} aria-pressed={playing} data-play={letter} className="play-button" onClick={() => run(() => engine.toggle(id))}>{playing ? <Pause size={19} fill="currentColor" aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}<span>{playing ? 'Пауза' : 'Играть'}</span></button>
    </div></div>
    <div className="sound-controls"><div className="deck-control">
      <div className="control-heading"><label htmlFor={`pitch-${letter}`}>Pitch</label><output>{signed(pitch)}</output><button type="button" aria-label={`Сбросить pitch ${letter}`} onClick={() => changePitch(0)}><RotateCcw size={13} aria-hidden="true" /></button></div>
      <input id={`pitch-${letter}`} data-pitch={letter} type="range" min="-16" max="16" step=".1" value={pitch} onChange={event => changePitch(Number(event.target.value))} onDoubleClick={() => changePitch(0)} />
    </div>
    <div className="deck-control tone-control">
      <div className="control-heading"><label htmlFor={`tone-${letter}`}>Фильтр</label><output>{toneName}</output><button type="button" aria-label={`Сбросить фильтр ${letter}`} onClick={() => changeTone(0)}><RotateCcw size={13} aria-hidden="true" /></button></div>
      <input id={`tone-${letter}`} data-tone={letter} type="range" min="-100" max="100" step="1" value={tone} onChange={event => changeTone(Number(event.target.value))} onDoubleClick={() => changeTone(0)} />
    </div></div>
    <div className="file-actions">
      <input ref={file} type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac" hidden aria-label={`Загрузить аудио ${letter}`} data-upload={letter} disabled={loading} onChange={event => {
        const selected = event.target.files?.[0]; event.target.value = ''
        if (!selected) return
        setLoading(true)
        run(async () => {
          try {
            await engine.upload(id, selected)
            setName(selected.name); setUploaded(true); setPeaks(waveform(engine.samples[id]))
          } finally { setLoading(false) }
        })
      }} />
      <button type="button" className="upload-button" aria-label={`Своё аудио ${letter}`} title="Своё аудио · до 40 МБ, 10 минут" disabled={loading} aria-busy={loading} onClick={() => file.current?.click()}><Upload size={17} aria-hidden="true" /><span>{loading ? 'Чтение…' : 'Своё аудио'}</span></button>
      {uploaded && <button type="button" className="reset-loop" aria-label={`Вернуть встроенный loop ${letter}`} onClick={() => run(async () => {
        await engine.resetLoop(id); setName(titles[id]); setUploaded(false); setPeaks(waveform(engine.samples[id]))
      })}><RotateCcw size={17} aria-hidden="true" /></button>}
    </div>
  </section>
}

function App() {
  const locale = useLocale()
  useEffect(() => { document.title = t('Turntable') }, [locale])
  const [engine] = useState(() => new TurntableEngine())
  const [crossfader, setCrossfader] = useState(.5)
  const [error, setError] = useState('')
  const [activePad, setActivePad] = useState<PadName | null>(null)
  const audioState = useRef<HTMLSpanElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const app = useRef<HTMLDivElement>(null)
  const padTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pads: { name: PadName; label: string; key: string }[] = [{ name: 'kick', label: 'Kick', key: '1' }, { name: 'snare', label: 'Snare', key: '2' }, { name: 'hat', label: 'Hat', key: '3' }, { name: 'stab', label: 'Stab', key: '4' }]

  const hitPad = (name: PadName) => {
    setError('')
    void engine.pad(name).then(() => {
      haptic('light'); setActivePad(name)
      if (padTimer.current) clearTimeout(padTimer.current)
      padTimer.current = setTimeout(() => setActivePad(null), 110)
    }).catch(cause => setError(cause instanceof Error ? cause.message : 'Не удалось включить звук.'))
  }

  useEffect(() => {
    let frame = 0
    const paint = () => {
      const level = engine.outputLevel()
      const state = engine.context?.state ?? 'idle'
      if (audioState.current) audioState.current.textContent = t(state === 'running' ? 'Звук включён' : 'Звук выключен')
      if (app.current) { app.current.dataset.audio = state; app.current.dataset.outputLevel = level.toFixed(6); app.current.dataset.padsPlayed = String(engine.padsPlayed) }
      if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, level * 4.5)})`
      if (!document.hidden) frame = requestAnimationFrame(paint)
    }
    const visibility = () => {
      cancelAnimationFrame(frame)
      if (document.hidden) {
        void engine.suspend()
        if (app.current) app.current.dataset.audio = 'suspended'
      } else frame = requestAnimationFrame(paint)
    }
    const pagehide = () => { void engine.suspend() }
    frame = requestAnimationFrame(paint)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pagehide)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', pagehide); if (padTimer.current) clearTimeout(padTimer.current); engine.dispose() }
  }, [engine])

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).matches('input, textarea, select, [contenteditable]')) return
      const pad = pads.find(item => item.key === event.key)
      if (pad) { event.preventDefault(); hitPad(pad.name) }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  return <div className="turntable-app" ref={app} data-audio="idle" data-output-level="0" data-pads-played="0">
    <header className="app-header">
      <a href="/" className="back-link" aria-label="В галерею"><ArrowLeft size={21} aria-hidden="true" /></a>
      <h1>Turntable</h1>
      <div className="audio-status"><Volume2 size={16} aria-hidden="true" /><span ref={audioState}>Звук выключен</span><div className="output-meter" aria-hidden="true"><div ref={meter} /></div></div>
      <Preferences />
    </header>
    <main>
      <div className="console">
        <div className="decks"><Deck id={0} engine={engine} onError={setError} /><Deck id={1} engine={engine} onError={setError} /></div>
        <div className="mixer">
          <section className="crossfader-section" aria-labelledby="crossfader-title">
            <div className="mixer-heading"><h2 id="crossfader-title">Кроссфейдер</h2><output data-crossfader-value>{crossfader === .5 ? 'Центр' : crossfader < .5 ? `A ${Math.round((1 - crossfader * 2) * 100)}%` : `B ${Math.round((crossfader * 2 - 1) * 100)}%`}</output><button type="button" onClick={() => { setCrossfader(.5); engine.setCrossfader(.5) }} aria-label="Кроссфейдер в центр"><RotateCcw size={14} aria-hidden="true" /></button></div>
            <div className="crossfader-control"><span className="deck-a-ink">A</span><input type="range" min="0" max="1" step=".001" aria-label="Кроссфейдер" data-crossfader value={crossfader} onChange={event => { const value = Number(event.target.value); setCrossfader(value); engine.setCrossfader(value) }} onDoubleClick={() => { setCrossfader(.5); engine.setCrossfader(.5) }} /><span className="deck-b-ink">B</span></div>
          </section>
          <section className="pads-section" aria-labelledby="pads-title"><div className="mixer-heading"><h2 id="pads-title">Сэмплы</h2><span>1–4</span></div><div className="pads">{pads.map(pad => <button type="button" key={pad.name} data-pad={pad.name} aria-label={`Сэмпл ${pad.label}`} aria-keyshortcuts={pad.key} className={activePad === pad.name ? 'is-hit' : ''} onPointerDown={event => { event.preventDefault(); hitPad(pad.name) }} onClick={event => { if (event.detail === 0) hitPad(pad.name) }}>{pad.label}</button>)}</div></section>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer className="help">Аудио остаётся на устройстве · до 40 МБ · до 10 мин</footer>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
