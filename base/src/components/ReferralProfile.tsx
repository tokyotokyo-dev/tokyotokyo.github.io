import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Copy, RefreshCw, Share2, Users } from 'lucide-react'
import { ApiError } from '../lib/api'
import { fetchReferral } from '../lib/referrals'
import type { Referral } from '../lib/referrals'
import '../referrals.css'

export function ReferralProfile({ demo }: { demo: boolean }) {
  type Result = { key: string; referral: Referral }
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const copyPending = useRef<object | null>(null)
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [copyNotice, setCopyNotice] = useState<{ result: Result; message: string } | null>(null)
  const [, observeAuth] = useState(() => window.Telegram?.WebApp?.initData ?? '')
  useEffect(() => {
    const sync = () => observeAuth(window.Telegram?.WebApp?.initData ?? '')
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])
  const auth = window.Telegram?.WebApp?.initData ?? ''
  const key = JSON.stringify([demo, auth])
  const latestKey = useRef(key)
  latestKey.current = key
  const latestResult = useRef(result)
  latestResult.current = result
  const generation = useRef(0)
  const available = !demo && !!auth
  const currentResult = available && result?.key === key ? result : null
  const referral = currentResult?.referral
  const loading = pending === key
  const error = failure?.key === key ? failure.message : ''
  const notice = copyNotice?.result === currentResult ? copyNotice?.message : ''

  useEffect(() => {
    const current = ++generation.current
    copyPending.current = null
    setCopyNotice(null)
    setFailure(null)
    setPending(open && available ? key : null)
    const isCurrent = () => generation.current === current && latestKey.current === key
      && (window.Telegram?.WebApp?.initData ?? '') === auth
    if (!open || !available) return
    void fetchReferral().then(value => {
      if (!isCurrent()) return
      const next = { key, referral: value }
      copyPending.current = null
      latestResult.current = next
      setResult(next)
    }).catch(cause => {
      if (!isCurrent()) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
        latestResult.current = null
        setResult(null)
        copyPending.current = null
        setCopyNotice(null)
      }
      setFailure({ key, message: cause instanceof Error ? cause.message : 'Не удалось загрузить приглашения. Повторите попытку.' })
    }).finally(() => {
      if (isCurrent()) setPending(null)
    })
    return () => { generation.current++; copyPending.current = null }
  }, [open, available, auth, key, attempt])

  const isLiveResult = (snapshot: Result | null) => !!snapshot && latestResult.current === snapshot
    && latestKey.current === key && snapshot.key === key && !demo
    && (window.Telegram?.WebApp?.initData ?? '') === auth

  function refresh() {
    copyPending.current = null
    setCopyNotice(null)
    observeAuth(window.Telegram?.WebApp?.initData ?? '')
    setAttempt(value => value + 1)
  }

  async function copyLink() {
    const snapshot = currentResult
    if (!isLiveResult(snapshot)) { observeAuth(window.Telegram?.WebApp?.initData ?? ''); return }
    if (!snapshot?.referral.url || copyPending.current) return
    const operation = {}
    copyPending.current = operation
    setCopyNotice(null)
    const isCurrent = () => copyPending.current === operation && isLiveResult(snapshot)
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      // Start the clipboard operation directly in the user's click gesture.
      await navigator.clipboard.writeText(snapshot.referral.url)
      if (isCurrent()) setCopyNotice({ result: snapshot, message: 'Ссылка скопирована.' })
    } catch {
      if (!isCurrent()) return
      input.current?.focus()
      input.current?.select()
      setCopyNotice({ result: snapshot, message: 'Не удалось скопировать. Выделите ссылку и скопируйте вручную.' })
    } finally {
      if (copyPending.current === operation) copyPending.current = null
    }
  }

  return <details className="account-disclosure referral-disclosure" onToggle={event => {
    if (!event.currentTarget.open) { copyPending.current = null; setCopyNotice(null) }
    setOpen(event.currentTarget.open)
  }}>
    <summary><Users size={19} strokeWidth={1.6} aria-hidden="true" /><span>Реферальная система<small aria-live="polite">{!available ? 'Недоступно' : referral ? `Приглашено: ${referral.invitedCount.toLocaleString('ru-RU')}` : 'Пригласить по ссылке'}</small></span><ChevronDown size={17} strokeWidth={1.7} aria-hidden="true" /></summary>
    <div className="referral-content" aria-busy={open && available && loading}>
      {!available ? <p className="referral-hint">{demo ? 'В демо-режиме приглашения недоступны.' : 'Откройте магазин в Telegram, чтобы увидеть приглашения.'}</p> : <>
        {loading && <p className="referral-hint" role="status">{referral ? 'Обновляем приглашения…' : 'Загрузка приглашений…'}</p>}
        {referral && <>
          {referral.url ? <>
            <label className="referral-label" htmlFor={`${id}-link`}>Ссылка приглашения</label>
            <input ref={input} id={`${id}-link`} className="referral-link-field" value={referral.url} type="text" readOnly autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={`${id}-hint`} onFocus={event => event.currentTarget.select()} />
            <div className="referral-actions">
              <button type="button" className="account-primary-button" onClick={() => void copyLink()}><Copy size={16} strokeWidth={1.7} aria-hidden="true" />Копировать ссылку</button>
              <a className="referral-share" href={`https://t.me/share/url?url=${encodeURIComponent(referral.url)}`} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={event => {
                if (!isLiveResult(currentResult)) { event.preventDefault(); observeAuth(window.Telegram?.WebApp?.initData ?? '') }
              }} onAuxClick={event => {
                if (!isLiveResult(currentResult)) { event.preventDefault(); observeAuth(window.Telegram?.WebApp?.initData ?? '') }
              }}><Share2 size={16} strokeWidth={1.7} aria-hidden="true" />Поделиться</a>
            </div>
            {notice && <p className="referral-notice" role="status">{notice}</p>}
          </> : <p className="referral-hint">Ссылка приглашения недоступна.</p>}
          <p className="referral-hint" id={`${id}-hint`}>Приглашение учитывается после запуска бота по ссылке.</p>
        </>}
        {error && <p className="referral-error" role="alert">{error}</p>}
        {(referral || error) && <button type="button" className="referral-refresh" disabled={loading} onClick={refresh}><RefreshCw size={15} strokeWidth={1.7} aria-hidden="true" />{error ? 'Повторить загрузку' : 'Обновить счётчик'}</button>}
      </>}
    </div>
  </details>
}
