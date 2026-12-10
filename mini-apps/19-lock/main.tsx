/** @jsxImportSource ../shared/localized */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Preferences, t, useLocale } from '../shared/preferences'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, Check, ChevronRight, RotateCcw, Volume2, VolumeX, Vibrate } from '../shared/icons'
import { haptic, readLocal, useAnimation, writeLocal } from '../shared/experience'
import '../shared/independent.css'
import './style.css'

type LockSpec = { name: string; detail: string; tolerance: number; pressure: number; angle: number }
type Stage = 'playing' | 'replacing' | 'opened' | 'finished'
type Best = { broken: number; seconds: number }
type Game = {
  lock: number; angle: number; turn: number; strain: number; held: boolean
  stage: Stage; broken: number; seconds: number; started: boolean; recover: number
  opening: number; nearPulse: number; jamPulse: number; warned: boolean
}

const LOCKS: LockSpec[] = [
  { name: 'Учебный', detail: 'Широкий допуск', tolerance: 12, pressure: .39, angle: -33 },
  { name: 'Латунный', detail: 'Средний допуск', tolerance: 8, pressure: .43, angle: 44 },
  { name: 'Стальной', detail: 'Узкий допуск', tolerance: 5, pressure: .48, angle: -48 },
  { name: 'Сейфовый', detail: 'Точный угол', tolerance: 2.5, pressure: .53, angle: 26 },
]
const STEP = 1 / 120
const LIMIT = 80
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
const clock = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`
const fresh = (): Game => ({ lock: 0, angle: 0, turn: 0, strain: 0, held: false, stage: 'playing', broken: 0, seconds: 0, started: false, recover: 0, opening: 0, nearPulse: 0, jamPulse: 0, warned: false })

function loadBest(): Best | null {
  const value = readLocal<Best | null>('lock:best', null)
  return value && Number.isFinite(value.seconds) && value.seconds > 0 && Number.isInteger(value.broken) && value.broken >= 0 ? value : null
}

class MechanicalAudio {
  context: AudioContext | null = null
  enabled = false
  async enable() {
    try {
      this.context ??= new AudioContext()
      await this.context.resume()
      this.enabled = true
      this.tick(220, .03, .035)
      return true
    } catch { return false }
  }
  stop() { this.enabled = false; void this.context?.suspend().catch(() => {}) }
  tick(frequency: number, duration = .035, volume = .04) {
    const context = this.context
    if (!this.enabled || !context || context.state !== 'running' || document.hidden) return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, context.currentTime)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, frequency * .35), context.currentTime + duration)
    gain.gain.setValueAtTime(volume, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + duration)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }
  close() { this.enabled = false; void this.context?.close().catch(() => {}); this.context = null }
}

function Screw({ x, y, rotation = 0 }: { x: number; y: number; rotation?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${rotation})`}>
    <circle cy="2" r="11" fill="#080c0d" />
    <circle r="10" fill="url(#plate-edge)" stroke="#0e1511" />
    <circle cy="-1" r="8" fill="url(#screw-face)" stroke="#9ba292" strokeWidth=".65" />
    <path d="M-5-2H5" stroke="#080c0d" strokeWidth="3" strokeLinecap="round" />
    <path d="M-5 0H5" stroke="#b9bdb0" strokeOpacity=".7" />
    <path d="M-5-6-3-4m7 7 2 1m-7 1-2 1" stroke="#c9cdbb" strokeWidth=".6" opacity=".35" />
  </g>
}

function Mechanism({ game, motion }: { game: Game; motion: boolean }) {
  const open = game.stage === 'opened' || game.stage === 'finished'
  const bent = game.strain * 35
  const shake = motion && game.held && game.strain > .15 ? Math.sin(game.seconds * 69) * game.strain * 1.8 : 0
  const angle = game.angle + shake
  const error = Math.abs(game.angle - LOCKS[game.lock].angle)
  const pinLift = clamp(error / (LOCKS[game.lock].tolerance * 2.5), 0, 1) * 5
  const pinCount = 5 + game.lock
  const pinSpacing = Math.min(18, 80 / (pinCount - 1))
  const pinStart = 240 - (pinSpacing * (pinCount - 1) + 10) / 2
  const angleMarks = Array.from({ length: 17 }, (_, index) => {
    const degrees = (index - 8) * 10
    const radians = degrees * Math.PI / 180
    const x1 = 240 + Math.sin(radians) * 104
    const y1 = 194 + Math.cos(radians) * 104
    const x2 = 240 + Math.sin(radians) * (index % 2 === 0 ? 115 : 110)
    const y2 = 194 + Math.cos(radians) * (index % 2 === 0 ? 115 : 110)
    return <path key={degrees} d={`M${x1} ${y1}L${x2} ${y2}`} stroke={index === 8 ? '#fff0bd' : '#44351d'} strokeWidth={index % 2 === 0 ? 1.4 : .8} opacity={index === 8 ? .9 : .65} />
  })
  const angleRadians = game.angle * Math.PI / 180
  const angleMarker = { x: 240 + Math.sin(angleRadians) * 109.5, y: 194 + Math.cos(angleRadians) * 109.5 }
  return <svg className="mechanism" viewBox="0 0 480 440" aria-hidden="true">
    <defs>
      <linearGradient id="steel" x1="0" y1="0" x2=".75" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#707b75" /><stop offset=".13" stopColor="#313b38" /><stop offset=".46" stopColor="#202826" /><stop offset=".8" stopColor="#111816" /><stop offset="1" stopColor="#3a4540" />
      </linearGradient>
      <linearGradient id="plate-edge" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8e9690" /><stop offset=".3" stopColor="#353e39" /><stop offset=".8" stopColor="#0a0e0c" /><stop offset="1" stopColor="#59665c" /></linearGradient>
      <linearGradient id="screw-face" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#b0b7a7" /><stop offset=".2" stopColor="#636f61" /><stop offset=".52" stopColor="#29362c" /><stop offset=".8" stopColor="#71816b" /><stop offset="1" stopColor="#2f3d30" /></linearGradient>
      <linearGradient id="brass" x1=".1" y1="0" x2=".85" y2="1"><stop stopColor="#fff1bd" /><stop offset=".13" stopColor="#d7ba73" /><stop offset=".28" stopColor="#927134" /><stop offset=".48" stopColor="#e7cf91" /><stop offset=".65" stopColor="#b68e49" /><stop offset=".85" stopColor="#755526" /><stop offset="1" stopColor="#392b17" /></linearGradient>
      <linearGradient id="brass-edge" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff2bb" /><stop offset=".2" stopColor="#b39458" /><stop offset=".5" stopColor="#584120" /><stop offset=".72" stopColor="#e5cb8a" /><stop offset="1" stopColor="#70542a" /></linearGradient>
      <linearGradient id="brass-side" x1="0" y1="0" x2=".9" y2="1"><stop stopColor="#847044" /><stop offset=".35" stopColor="#b5934e" /><stop offset=".55" stopColor="#59431e" /><stop offset=".8" stopColor="#3d2e17" /><stop offset="1" stopColor="#b59451" /></linearGradient>
      <linearGradient id="plug" x1=".1" y1="0" x2=".85" y2="1"><stop stopColor="#fff0ba" /><stop offset=".17" stopColor="#c2a365" /><stop offset=".38" stopColor="#84622c" /><stop offset=".48" stopColor="#dab97b" /><stop offset=".57" stopColor="#ac8a4c" /><stop offset=".83" stopColor="#d5b575" /><stop offset="1" stopColor="#6a4d23" /></linearGradient>
      <radialGradient id="oxidation" cx=".7" cy=".7" r=".65"><stop offset=".5" stopColor="#181f13" stopOpacity="0" /><stop offset="1" stopColor="#292e16" stopOpacity=".45" /></radialGradient>
      <linearGradient id="specular" x1=".1" y1="0" x2=".8" y2="1"><stop stopColor="#fff9dc" stopOpacity=".8" /><stop offset=".27" stopColor="#fff1bb" stopOpacity="0" /><stop offset=".6" stopColor="#fcda90" stopOpacity="0" /><stop offset="1" stopColor="#fff1bd" stopOpacity=".6" /></linearGradient>
      <linearGradient id="pick-metal" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#515f60" /><stop offset=".4" stopColor="#eff2df" /><stop offset=".57" stopColor="#b8c6be" /><stop offset="1" stopColor="#566762" /></linearGradient>
      <pattern id="machining" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1H4" stroke="#fff1cd" strokeOpacity=".055" strokeWidth=".5" /></pattern>
      <clipPath id="plate-clip"><rect x="76" y="44" width="328" height="302" rx="40" /></clipPath>
      <clipPath id="brass-clip"><circle cx="240" cy="191" r="113" /></clipPath>
      <filter id="shadow" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="13" stdDeviation="11" floodColor="#000" floodOpacity=".6" /></filter>
      <filter id="tool-shadow" x="-100%" y="-50%" width="300%" height="220%"><feDropShadow dx="3" dy="4" stdDeviation="2" floodColor="#000" floodOpacity=".7" /></filter>
      <radialGradient id="recess"><stop offset=".6" stopColor="#030807" /><stop offset="1" stopColor="#1f2821" /></radialGradient>
    </defs>
    <g transform="translate(-52.8 -42.68) scale(1.22)">
    <ellipse cx="244" cy="360" rx="170" ry="24" fill="#060a08" opacity=".55" />
    <g filter="url(#shadow)">
      <rect x="70" y="46" width="344" height="320" rx="49" fill="#0a110c" stroke="#364132" />
      <rect x="68" y="36" width="344" height="320" rx="49" fill="url(#plate-edge)" />
      <rect x="71" y="39" width="338" height="314" rx="46" fill="url(#steel)" stroke="#101712" />
      <rect x="75" y="43" width="330" height="305" rx="42" fill="url(#machining)" />
      <path d="M119 40H361Q407 40 407 85M71 91V300" stroke="#c3cbb8" strokeOpacity=".3" fill="none" />
      <path d="M81 311q7 32 35 33h241q38 0 43-34" stroke="#090f0a" strokeWidth="3" fill="none" />
      <g clipPath="url(#plate-clip)" opacity=".28">{Array.from({ length: 54 }, (_, i) => {
        const x = 76 + ((i * 83.71) % 330), y = 45 + ((i * 51.31) % 300)
        return <path key={i} d={`M${x} ${y}l${3 + i % 21} ${i % 3 === 0 ? -1.2 : .4}`} stroke={i % 3 ? '#91a085' : '#070d09'} strokeWidth={i % 4 ? '.4' : '.8'} />
      })}</g>
      <Screw x={105} y={73} rotation={35} /><Screw x={375} y={73} rotation={-20} />
      <Screw x={105} y={319} rotation={-45} /><Screw x={375} y={319} rotation={15} />
      <circle cx="244" cy="206" r="132" fill="#070c08" opacity=".8" />
      <circle cx="243" cy="202" r="128" fill="url(#brass-side)" stroke="#372e1a" strokeWidth="1.5" />
      <path d="M114 201a129 129 0 0 0 258 0" fill="none" stroke="#b09253" strokeWidth="1.5" opacity=".7" />
      <circle cx="240" cy="191" r="126" fill="url(#brass-edge)" stroke="#68522c" strokeWidth="1" />
      <circle cx="240" cy="191" r="120" fill="none" stroke="url(#specular)" strokeWidth="4" />
      <circle cx="240" cy="191" r="115" fill="url(#brass)" stroke="#46371c" strokeWidth="2" />
      <circle cx="240" cy="191" r="114" fill="url(#oxidation)" />
      <g clipPath="url(#brass-clip)">
        {Array.from({ length: 29 }, (_, i) => <circle key={i} cx="240" cy="191" r={77 + i * 1.3} fill="none" stroke={i % 4 ? '#ffecab' : '#493719'} strokeWidth=".35" opacity={i % 4 ? '.12' : '.24'} />)}
        <path d="M142 224q13 44 55 58m-53-53q13 38 46 52m144-143-9-10m-179 48 3-19m148 83 7-2m-127 12 9-1m-24-66 18-9m104 87 9-2m-136 2 13-3m99-111 6-2" stroke="#fff0bd" strokeWidth=".9" opacity=".32" fill="none" />
        <path d="m300 105-7 8m-157 72 12-4m164 56 9-3m-10 8 11-2m-168 13 19-4m-24-20 12-2m123-98 17-4m-58 173 19-1m-15-2 10-1" stroke="#44341b" strokeWidth=".7" opacity=".55" />
      </g>
      <path d="M138 154a109 109 0 0 1 91-72" fill="none" stroke="#f8e3a2" strokeWidth="1.2" opacity=".65" />
      <path d="M236 79H244L240 86Z" fill="#392d19" />
      <text x="240" y="118" textAnchor="middle" fill="#40351f" fontSize="9" fontFamily="inherit" letterSpacing="3">LOCKPICK</text>
      <g className="angle-scale" aria-hidden="true">
        {angleMarks}
        <circle cx={angleMarker.x} cy={angleMarker.y} r="3.2" fill="#f4dda0" stroke="#332818" strokeWidth="1.2" />
      </g>
      <circle cx="240" cy="194" r="72" fill="#362c18" stroke="#dec282" strokeWidth="1" />
      <circle cx="240" cy="194" r="67" fill="url(#brass-edge)" />
      <circle cx="241" cy="198" r="63" fill="#45321a" />
      <g transform={`rotate(${game.turn * 90} 240 194)`}>
        <circle cx="240" cy="194" r="61" fill="url(#plug)" stroke="#5a4425" strokeWidth="2" />
        <circle cx="240" cy="194" r="57" fill="none" stroke="#f4da9c" strokeOpacity=".28" />
        <path d="M192 163a56 56 0 0 1 66-22M205 235a54 54 0 0 0 69-7" stroke="#fff0bf" strokeOpacity=".6" strokeWidth=".65" fill="none" />
        <path d="M218 202l-11 2m44-40 8-3m-37 40-10 2m45-15 13-4m-15 29 7-1m-31 6-5 3" stroke="#5b401b" strokeOpacity=".55" strokeWidth=".7" />
        <path d="M238 138h4v9h-4z" fill="#42341c" />
        <path d="M233 173c0-7 14-7 14 0v15l-4 3v7h9v7h-8v18h-13v-25l-4-4v-10h6z" fill="url(#recess)" stroke="#65512e" strokeWidth="1.2" />
        <path d="M248 175v10l-5 4m-10 11v21" fill="none" stroke="#ebcb84" strokeOpacity=".5" />
        <circle cx="240" cy="244" r="2" fill="#725832" />
      </g>
      <g className={`pin-window${error <= LOCKS[game.lock].tolerance ? ' is-aligned' : ''}`}>
        <path d="M195 120Q195 110 205 110H275Q285 110 285 120V157Q285 164 278 164H202Q195 164 195 157Z" fill="#151a17" stroke="#342b1b" strokeWidth="2" />
        <path d="M198 120Q198 113 205 113H275Q282 113 282 120V155H198Z" fill="url(#recess)" stroke="#a8894a" strokeWidth="1" />
        <path d="M201 119H279M201 157H279" stroke="#d4b972" strokeOpacity=".42" strokeWidth="1" />
        {Array.from({ length: pinCount }, (_, index) => {
          const x = pinStart + index * pinSpacing
          const pinY = 142 + pinLift
          return <g className="pin-stack" key={index}>
            <rect x={x} y="118" width="10" height="28" rx="4" fill="#070a09" stroke="#463c28" strokeWidth=".7" />
            <path d={`M${x + 5} 119v3m-4 2 8 2-8 2 8 2-8 2 8 2-8 2 8 2`} fill="none" stroke="#c2a45e" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" opacity=".9" />
            <rect x={x + 1.2} y="128" width="7.6" height="14" rx="2" fill="url(#brass-edge)" stroke="#47371c" strokeWidth=".55" />
            <rect x={x + 1.2} y={pinY} width="7.6" height={Math.max(5, 158 - pinY)} rx="2" fill="url(#plug)" stroke="#47371c" strokeWidth=".6" />
            <path d={`M${x + 2.5} ${pinY + 2}v${Math.max(1, 154 - pinY)}`} stroke="#fff0bd" strokeOpacity=".45" strokeWidth=".8" />
          </g>
        })}
        <path d="M199 142H281" stroke="#090b09" strokeWidth="1.5" />
        <circle cx="201" cy="116" r="1.8" fill="#d1bb7b" />
        <circle cx="279" cy="116" r="1.8" fill="#d1bb7b" />
        <path d="M201 160h78" stroke="#f2d994" strokeOpacity=".7" strokeWidth=".7" />
      </g>
      <text x="240" y="289" textAnchor="middle" fill="#4a391d" fontSize="9" fontFamily="inherit" letterSpacing="2">{`${pinCount} PIN`}</text>
    </g>
    <g transform={`rotate(${game.turn * 90} 240 194)`} filter="url(#tool-shadow)">
      <path d="M241 196v77h20v80" fill="none" stroke="#131b19" strokeWidth="9" strokeLinejoin="round" />
      <path d="M240 195v77h20v80" fill="none" stroke="url(#pick-metal)" strokeWidth="6" strokeLinejoin="round" />
      <path d="M258 291h6v58h-6z" fill="#3a4943" />
      <path d="M261 297v42" stroke="#718478" strokeWidth="1.5" />
    </g>
    {game.stage !== 'replacing' && <g className={open ? 'pick pick-open' : 'pick'} transform={`rotate(${-angle} 240 194)`} filter="url(#tool-shadow)">
      <path d={`M240 194Q${240 + bent} 241 240 289L240 340`} fill="none" stroke="#17201d" strokeWidth="7" strokeLinecap="round" />
      <path d={`M240 194Q${240 + bent} 241 240 289L240 340`} fill="none" stroke="url(#pick-metal)" strokeWidth="4" strokeLinecap="round" />
      <rect x="232" y="296" width="16" height="97" rx="7" fill="#0d1511" stroke="#536154" />
      <rect x="235" y="301" width="10" height="85" rx="4" fill="#36493b" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <path key={i} d={`M235 ${314 + i * 8}h10`} stroke="#18291c" strokeWidth="2" />)}
      <path d="M235 303v78" stroke="#7c8f75" strokeOpacity=".3" />
    </g>}
    {game.stage === 'replacing' && <g className="broken-pick" transform={`rotate(${-angle} 240 194)`}>
      <path d="M240 194l2 50-5 7 7 3-4 15" fill="none" stroke="#b5c2ad" strokeWidth="4" />
      <path d="M239 287l5 39" stroke="#b5c2ad" strokeWidth="4" /><rect x="236" y="319" width="16" height="68" rx="5" fill="#384c3c" />
    </g>}
    {open && <g className="open-check" transform="translate(366 282)"><circle r="24" fill="#c0cba2" stroke="#263e27" strokeWidth="2" /><path d="m-10 0 7 7 14-15" fill="none" stroke="#273a25" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></g>}
    </g>
  </svg>
}

function App() {
  const locale = useLocale()
  useEffect(() => { document.title = t('Lockpick') }, [locale])
  const model = useRef<Game>(fresh())
  const [game, setGame] = useState<Game>(model.current)
  const [best, setBest] = useState(loadBest)
  const [haptics, setHaptics] = useState(() => readLocal('lock:haptics', true) === true)
  const [sound, setSound] = useState(false)
  const [audioMessage, setAudioMessage] = useState('')
  const [motion, setMotion] = useState(true)
  const [newBest, setNewBest] = useState(false)
  const [announcement, setAnnouncement] = useState('Первый замок. Выберите угол и удерживайте натяжение.')
  const [paused, setPaused] = useState(false)
  const audio = useRef<MechanicalAudio>(new MechanicalAudio())
  const pressed = useRef(new Set<string>())
  const torquePointer = useRef<number | null>(null)
  const anglePointer = useRef<number | null>(null)
  const arc = useRef<HTMLDivElement>(null)
  const accumulator = useRef(0)
  const lastPaint = useRef(0)
  const pulseQueue = useRef<number[]>([])
  const hapticsRef = useRef(haptics)
  const soundRef = useRef(sound)
  hapticsRef.current = haptics
  soundRef.current = sound

  const pulse = (kind: 'soft' | 'light' | 'medium' | 'heavy', delay = 0) => {
    if (!hapticsRef.current || document.hidden) return
    if (!delay) haptic(kind)
    else pulseQueue.current.push(window.setTimeout(() => { if (hapticsRef.current && !document.hidden) haptic(kind) }, delay))
  }
  const clearPulses = () => { pulseQueue.current.forEach(window.clearTimeout); pulseQueue.current = [] }
  const release = () => {
    model.current.held = false
    torquePointer.current = null
    anglePointer.current = null
    pressed.current.clear()
    setGame({ ...model.current })
  }

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setMotion(!media.matches)
    updateMotion()
    media.addEventListener('change', updateMotion)
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
      if (target instanceof HTMLInputElement && (target.type !== 'range' || event.code !== 'Space')) return
      if (event.code === 'Space' && target instanceof HTMLButtonElement && target.dataset.torque === undefined && target !== document.body) return
      if (event.code === 'Space' || event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault()
        if (model.current.stage !== 'playing') return
        pressed.current.add(event.code)
        model.current.started = true
        if (event.code === 'Space') { model.current.held = true; setPaused(false) }
      }
    }
    const keyup = (event: KeyboardEvent) => {
      pressed.current.delete(event.code)
      if (event.code === 'Space') { model.current.held = torquePointer.current !== null; setGame({ ...model.current }) }
    }
    const blur = () => { release(); clearPulses(); if (soundRef.current) { audio.current.stop(); setSound(false) }; if (model.current.started && model.current.stage === 'playing') setPaused(true) }
    const visibility = () => { if (document.hidden) blur() }
    const cancel = () => release()
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    window.addEventListener('pointercancel', cancel)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      media.removeEventListener('change', updateMotion)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pointercancel', cancel)
      document.removeEventListener('visibilitychange', visibility)
      clearPulses(); audio.current.close()
    }
  }, [])

  const finish = (current: Game) => {
    current.stage = 'opened'
    current.held = false
    current.strain = 0
    current.turn = 1
    torquePointer.current = null
    pressed.current.clear()
    pulse('medium'); pulse('light', 95)
    audio.current.tick(640, .12, .07)
    setAnnouncement(`Замок ${current.lock + 1} открыт.${current.lock < 3 ? ' Перейдите к следующему.' : ' Все четыре замка открыты.'}`)
    if (current.lock === 3) {
      current.stage = 'finished'
      const record = { broken: current.broken, seconds: Math.round(current.seconds * 100) / 100 }
      const old = loadBest()
      const isBest = !old || record.broken < old.broken || (record.broken === old.broken && record.seconds < old.seconds)
      setNewBest(isBest)
      if (isBest) { writeLocal('lock:best', record); setBest(record) }
    }
  }

  useAnimation((dt, time) => {
    const current = model.current
    if (paused || !current.started || current.stage === 'opened' || current.stage === 'finished') return
    accumulator.current = Math.min(accumulator.current + dt, .1)
    let urgent = false
    while (accumulator.current >= STEP) {
      accumulator.current -= STEP
      if (current.started && (current.stage === 'playing' || current.stage === 'replacing')) current.seconds += STEP
      if (current.stage === 'replacing') {
        current.recover -= STEP
        if (current.recover <= 0) { current.stage = 'playing'; current.strain = 0; current.turn = 0; urgent = true; setAnnouncement('Новая отмычка. Отпустите натяжение и попробуйте другой угол.') }
        continue
      }
      if (current.stage !== 'playing') continue
      if (!current.held) {
        const direction = Number(pressed.current.has('ArrowRight')) - Number(pressed.current.has('ArrowLeft'))
        if (direction) { current.started = true; current.angle = clamp(current.angle + direction * 42 * STEP, -LIMIT, LIMIT) }
        current.turn = Math.max(0, current.turn - STEP * 1.5)
        current.strain = Math.max(0, current.strain - STEP * .9)
        current.opening = 0
        current.warned = false
        continue
      }
      const spec = LOCKS[current.lock]
      const distance = Math.abs(current.angle - spec.angle)
      const correct = distance <= spec.tolerance
      const allowed = correct ? 1 : .12 + .61 * Math.exp(-(distance - spec.tolerance) / 18)
      const before = current.turn
      current.turn = Math.min(allowed, current.turn + STEP * .56)
      if (correct) {
        current.strain = Math.max(0, current.strain - STEP * 1.1)
        if (current.turn >= .999) { current.opening += STEP; if (current.opening > .15) { finish(current); urgent = true; break } }
        if (before < .8 && current.turn >= .8) { pulse('light'); audio.current.tick(490) }
      } else if (current.turn >= allowed - .002) {
        current.strain = Math.min(1, current.strain + STEP * spec.pressure * (.72 + distance / 140))
        current.jamPulse -= STEP
        if (current.jamPulse <= 0) { pulse(current.strain > .5 ? 'heavy' : 'medium'); audio.current.tick(95 + (1 - current.strain) * 80, .04, .035); current.jamPulse = .42 }
        if (current.strain >= .72 && !current.warned) { current.warned = true; pulse('heavy'); pulse('light', 90); setAnnouncement('Высокая нагрузка. Отпустите натяжение, чтобы не сломать отмычку.') }
        if (current.strain >= 1) {
          current.stage = 'replacing'; current.recover = .85; current.broken += 1; current.held = false; current.turn = 0
          torquePointer.current = null; pressed.current.clear(); clearPulses(); pulse('heavy'); pulse('heavy', 100); pulse('light', 220)
          audio.current.tick(290, .17, .09)
          setAnnouncement('Отмычка сломалась. Новая отмычка устанавливается автоматически.'); urgent = true
        }
      } else {
        current.nearPulse -= STEP
        if (distance < spec.tolerance + 17 && current.nearPulse <= 0) { pulse('soft'); audio.current.tick(360, .025, .023); current.nearPulse = .28 }
      }
    }
    if (urgent || time - lastPaint.current >= 1 / 40) { setGame({ ...current }); lastPaint.current = time }
  })

  const setAngle = (value: number) => {
    const current = model.current
    if (current.held || current.stage !== 'playing') return
    current.angle = clamp(value, -LIMIT, LIMIT)
    current.started = true
    setPaused(false)
    setGame({ ...current })
  }
  const angleFromPointer = (event: ReactPointerEvent) => {
    if (!arc.current) return
    const box = arc.current.getBoundingClientRect()
    const x = event.clientX - (box.left + box.width / 2)
    const y = event.clientY - (box.top + box.height * (194 / 440))
    const degrees = Math.atan2(x, y) * 180 / Math.PI
    setAngle(clamp(degrees, -LIMIT, LIMIT))
  }
  const startAngle = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target
    if (event.button !== 0 || !(target instanceof SVGElement) || !target.closest('.pick') || model.current.held || anglePointer.current !== null) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
    anglePointer.current = event.pointerId
    angleFromPointer(event)
  }
  const stopAngle = (event: ReactPointerEvent<HTMLDivElement>) => { if (anglePointer.current === event.pointerId) anglePointer.current = null }
  const startTorque = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || model.current.stage !== 'playing' || torquePointer.current !== null) return
    event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId)
    torquePointer.current = event.pointerId; model.current.held = true; model.current.started = true
    setPaused(false); setGame({ ...model.current })
  }
  const stopTorque = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (torquePointer.current !== event.pointerId) return
    torquePointer.current = null; model.current.held = pressed.current.has('Space'); setGame({ ...model.current })
  }
  const next = () => {
    clearPulses(); pressed.current.clear(); torquePointer.current = null; anglePointer.current = null
    const current = model.current
    if (current.stage === 'finished') { model.current = fresh(); setNewBest(false) }
    else if (current.stage === 'opened') model.current = { ...current, lock: current.lock + 1, angle: 0, turn: 0, strain: 0, held: false, stage: 'playing', opening: 0, nearPulse: 0, jamPulse: 0, warned: false }
    setGame({ ...model.current }); setPaused(false)
    setAnnouncement(`Замок ${model.current.lock + 1}. ${LOCKS[model.current.lock].detail}.`)
  }
  const toggleSound = async () => {
    if (sound) { audio.current.stop(); setSound(false); return }
    const available = await audio.current.enable()
    setSound(available)
    if (!available) setAudioMessage('Звук недоступен в этом браузере.')
  }
  const spec = LOCKS[game.lock]
  const open = game.stage === 'opened' || game.stage === 'finished'
  const jammed = game.held && game.strain > .025
  const status = paused ? 'Пауза: коснитесь управления' : game.stage === 'replacing' ? 'Отмычка сломалась. Ставим новую…' : open ? 'Механизм открыт' : game.strain > .72 ? 'Отпустите натяжение: отмычка на пределе' : jammed ? 'Сопротивление. Отпустите и измените угол' : game.held ? 'Цилиндр поворачивается…' : game.strain > .08 ? 'Нагрузка снижается. Ищите другой угол' : 'Найдите угол. Проверьте натяжением.'

  return <main className="lock-app" data-app="lock" data-lock={game.lock + 1} data-stage={game.stage} data-angle={game.angle.toFixed(2)} data-turn={game.turn.toFixed(4)} data-strain={game.strain.toFixed(4)} data-held={game.held} data-broken={game.broken} data-paused={paused}>
    <header className="topbar">
      <a href="/" className="back-button" aria-label="В галерею"><ArrowLeft size={21} /></a>
      <h1>Lockpick</h1>
      <Preferences />
    </header>

    <div className="session-line"><ol className="lock-sequence" aria-label="Четыре замка">{LOCKS.map((lock, index) => <li key={lock.name} className={index < game.lock || (index === game.lock && open) ? 'complete' : index === game.lock ? 'current' : ''} aria-current={index === game.lock ? 'step' : undefined}><span>{index < game.lock || (index === game.lock && open) ? <Check size={12} strokeWidth={3} /> : index + 1}</span><span className="sequence-name">{lock.name}</span></li>)}</ol>
      <div className="game-preferences">
        <button className="icon-button" type="button" aria-label={sound ? 'Выключить звук' : 'Включить звук'} aria-pressed={sound} onClick={() => void toggleSound()}><span className="sound-icon">{sound ? <Volume2 size={19} /> : <VolumeX size={19} />}</span></button>
        <button className="icon-button" type="button" aria-label={haptics ? 'Выключить вибрацию' : 'Включить вибрацию'} aria-pressed={haptics} onClick={() => { setHaptics(!haptics); writeLocal('lock:haptics', !haptics); if (haptics) clearPulses() }}><Vibrate size={19} />{!haptics && <span className="off-slash" />}</button>
      </div>
      <span className="timer" aria-label={`Время ${clock(game.seconds)}`}>{clock(game.seconds)}</span></div>

    <div className="workbench"><section className="play-area" aria-labelledby="lock-title">
      <div className="lock-heading"><div><h2 id="lock-title">{spec.name}<span> замок</span></h2><p>{spec.detail}</p></div><div className="turn-readout"><span>Поворот цилиндра</span><output data-turn-display>{Math.round(game.turn * 90)}° <span>/ 90°</span></output></div></div>
      <div className={`mechanism-stage${jammed ? ' is-jammed' : ''}${open ? ' is-open' : ''}${game.held ? ' angle-locked' : ''}`} ref={arc} onPointerDown={startAngle} onPointerMove={event => { if (anglePointer.current === event.pointerId) angleFromPointer(event) }} onPointerUp={stopAngle} onPointerCancel={stopAngle} onLostPointerCapture={stopAngle} data-angle-pad><Mechanism game={game} motion={motion} /></div>
      <div className="feedback">
        <p className={`mechanical-status${game.strain > .72 ? ' danger' : ''}${open ? ' success' : ''}`} data-status>{open && <Check size={16} />}{status}</p>
      </div>
    </section>

    <div className="interaction">{open ? <section className="result" aria-labelledby="result-title">
      <div className="result-heading"><h2 id="result-title">{game.stage === 'finished' ? 'Четыре из четырёх' : `Замок ${game.lock + 1} открыт`}</h2><p>{game.stage === 'finished' ? newBest ? 'Новый личный рекорд' : 'Все механизмы пройдены' : 'Следующий замок потребует большей точности'}</p></div>
      <dl className="result-stats"><div><dt>Время</dt><dd>{clock(game.seconds)}</dd></div><div><dt>Сломано отмычек</dt><dd>{game.broken}</dd></div></dl>
      <button className="next-button" type="button" onClick={next} data-next>{game.stage === 'finished' ? <><RotateCcw size={18} /> Ещё раз</> : <>Следующий замок <ChevronRight size={19} /></>}</button>
    </section> : <section className="controls" aria-label="Управление замком">
      <div className="angle-control">
        <div className="control-caption"><label htmlFor="pick-angle">Угол отмычки</label><output htmlFor="pick-angle">{game.angle > 0 ? '+' : ''}{Math.round(game.angle)}°</output></div>
        <input id="pick-angle" data-angle-input type="range" min={-LIMIT} max={LIMIT} step="0.5" value={game.angle} disabled={game.held || game.stage !== 'playing'} onChange={event => setAngle(Number(event.target.value))} aria-label="Угол отмычки" aria-describedby="angle-help" />
        <div className="angle-limits" aria-hidden="true"><span>−80°</span><span>+80°</span></div>
         <p id="angle-help" className="control-help">{game.held ? 'Отпустите натяжение' : locale === 'ru' ? 'Перетащите отмычку или сдвиньте шкалу.' : 'Drag the pick or adjust the slider.'}</p>
      </div>
      <div className="torque-control">
        <span className="control-caption">Натяжение</span>
        <button className={`torque-button${game.held ? ' is-held' : ''}`} data-torque type="button" aria-label="Натяжение: удерживайте для поворота цилиндра" aria-pressed={game.held} aria-describedby="torque-help" disabled={game.stage !== 'playing'} onPointerDown={startTorque} onPointerUp={stopTorque} onPointerCancel={stopTorque} onLostPointerCapture={stopTorque}>
          <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true"><path d="M10 29a13 13 0 1 1 22-5M32 13v11H21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M18 18v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <span>{game.stage === 'replacing' ? 'Замена…' : game.held ? 'Держите' : 'Удерживать'}</span>
        </button>
        <p id="torque-help" className="control-help">Вторым пальцем</p>
        <div className="strain-label"><label htmlFor="strain-meter">Нагрузка на отмычку</label><span>{Math.round(game.strain * 100)}%</span></div>
        <meter id="strain-meter" className={game.strain > .72 ? 'strain-meter danger' : 'strain-meter'} min={0} max={1} low={.4} high={.72} optimum={0} value={game.strain} aria-label="Нагрузка на отмычку" />
      </div>
    </section>}

    {!open && <details className="tutorial"><summary>Как открыть замок</summary><p><span>Слева выберите угол.</span> <span>Справа удерживайте натяжение.</span></p><p>Упёрлось? Отпустите и сдвиньте отмычку.</p></details>}
    <footer className="game-footer"><p className="keyboard-help"><span><ArrowLeft size={12} /><ArrowRight size={12} /> угол</span><span><kbd>Пробел</kbd> натяжение</span></p><p className="broken-count">Сломано: <strong>{game.broken}</strong></p></footer>
    {best && <p className="personal-best">Лучший проход <span>{best.broken} сломано · {clock(best.seconds)}</span></p>}
    </div></div>
    <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    {audioMessage && <p className="audio-message" role="status">{audioMessage}</p>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
