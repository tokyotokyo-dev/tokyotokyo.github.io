import { type ReactNode, useEffect, useRef } from 'react'
import { ArrowLeft } from './icons'
import { Preferences, t, useLocale } from './preferences'

export function AppHeader({ title, children }: { title: string; children?: ReactNode }) {
  const locale = useLocale()
  useEffect(() => { document.title = t(title) }, [title, locale])
  return <header className={`lab-header${children ? ' has-actions' : ''}`}><a className="lab-back" href="/" aria-label={t('В галерею')}><ArrowLeft size={21} aria-hidden="true" /></a><div className="lab-identity"><h1>{t(title)}</h1></div><div className="lab-header-actions">{children}</div><Preferences /></header>
}

export function haptic(style: 'light' | 'medium' | 'heavy' | 'soft' | 'rigid' = 'light') {
  if (new URLSearchParams(location.search).has('preview')) return
  const app = (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { impactOccurred: (style: string) => void } } } }).Telegram?.WebApp
  try { app?.HapticFeedback?.impactOccurred(style) } catch { /* Optional device feedback. */ }
}

export function readLocal<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(`portfolio:${key}`); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
export function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(`portfolio:${key}`, JSON.stringify(value)) } catch { /* The current session remains usable. */ }
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function useAnimation(frame: (dt: number, time: number) => void) {
  const latest = useRef(frame)
  latest.current = frame
  useEffect(() => {
    let id = 0, previous = 0
    const step = (time: number) => {
      if (!document.hidden) latest.current(Math.min((time - (previous || time)) / 1000, .05), time / 1000)
      previous = time
      id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [])
}
