import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronDown, Ticket } from 'lucide-react'
import { normalizeDistributorCode, validDistributorCode } from '../data/discounts'
import { validateDistributorCode } from '../lib/api'
import '../discounts.css'

const currentAuth = () => window.Telegram?.WebApp?.initData ?? ''

export function DistributorCodeProfile({ code, demo, onChange }: { code: string; demo: boolean; onChange: (code: string) => boolean }) {
  const id = useId()
  const [draft, setDraft] = useState(code)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [auth, setAuth] = useState(currentAuth)
  const generation = useRef(0)
  const pending = useRef(false)
  const scope = JSON.stringify([demo, auth])
  const latestScope = useRef(scope)
  latestScope.current = scope
  const available = !demo && !!auth && currentAuth() === auth
  useEffect(() => () => { generation.current += 1 }, [])
  useEffect(() => {
    let observed = currentAuth()
    const sync = () => {
      const next = currentAuth()
      if (next === observed) return
      observed = next
      generation.current += 1
      pending.current = false
      setBusy(false); setError(''); setNotice(''); setAuth(next)
    }
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])
  useEffect(() => {
    generation.current += 1
    pending.current = false
    setBusy(false); setError(''); setNotice('')
  }, [scope])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (pending.current || !available || currentAuth() !== auth) return
    const candidate = normalizeDistributorCode(draft)
    setError('')
    setNotice('')
    if (!validDistributorCode(candidate)) { setError('От 3 до 32 символов: латинские буквы, цифры, дефис или подчёркивание.'); return }
    const current = ++generation.current
    pending.current = true
    setBusy(true)
    const isCurrent = () => current === generation.current && latestScope.current === scope && currentAuth() === auth
    try {
      const discount = await validateDistributorCode(candidate, auth)
      if (!isCurrent()) return
      if (!onChange(discount.code)) { setError('Не удалось сохранить код. Повторите попытку.'); return }
      setDraft(discount.code)
      setNotice(`Код ${discount.code} сохранён. Расчёт скидки доступен в корзине.`)
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Не удалось проверить код. Повторите попытку.')
    } finally {
      if (current === generation.current) { pending.current = false; setBusy(false) }
    }
  }

  return <details className="account-disclosure distributor-disclosure">
    <summary><Ticket size={19} strokeWidth={1.6} aria-hidden="true" /><span>Дистрибьюторский код<small>{code || 'Скидка на заказ'}</small></span><ChevronDown size={17} strokeWidth={1.7} aria-hidden="true" /></summary>
    <form className="discount-code-form" onSubmit={save} aria-busy={busy}>
      <label htmlFor={`${id}-code`}>Дистрибьюторский код</label>
      <div className="discount-code-controls"><input id={`${id}-code`} value={draft} maxLength={32} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} disabled={!available} aria-invalid={!!error} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} onChange={event => { generation.current += 1; pending.current = false; setBusy(false); setDraft(event.target.value); setError(''); setNotice('') }} /><button className="account-primary-button" type="submit" disabled={busy || !available || !draft.trim()}>{busy ? 'Проверка…' : 'Сохранить код'}</button></div>
      <p className="discount-code-hint" id={`${id}-hint`}>{demo ? 'В демо-режиме коды не применяются.' : !available ? 'Для проверки кода откройте магазин в Telegram.' : 'Задействуйте код в корзине, чтобы увидеть скидку и итог до оформления.'}</p>
      {error && <p className="discount-code-error" id={`${id}-error`} role="alert">{error}</p>}
      {notice && <p className="discount-code-success" role="status">{notice}</p>}
      {code && <button className="discount-code-remove" type="button" onClick={() => { generation.current += 1; pending.current = false; setBusy(false); setNotice(''); if (!onChange('')) { setError('Не удалось убрать код. Повторите попытку.'); return } setDraft(''); setError(''); setNotice('Код убран.') }}>Убрать код</button>}
    </form>
  </details>
}
