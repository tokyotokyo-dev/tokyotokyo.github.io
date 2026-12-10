import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, LoaderCircle, Plus, RefreshCw } from 'lucide-react'
import { addAdministrator, ApiError, fetchAdministrators } from '../lib/api'
import type { Administrator } from '../lib/api'

type Props = {
  expectedAuth: string
  currentUserId: number
  onAccessDenied: () => void
  onSavingChange: (saving: boolean) => void
}
const liveAuth = () => window.Telegram?.WebApp?.initData ?? ''
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
const denied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403)

export function AdministratorsAdmin({ expectedAuth, currentUserId, onAccessDenied, onSavingChange }: Props) {
  const prefix = useId()
  const [administrators, setAdministrators] = useState<Administrator[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const lifetime = useRef(0)
  const mounted = useRef(false)
  const generation = useRef(0)
  const pending = useRef(false)
  const owns = useCallback((owner: number) => mounted.current && lifetime.current === owner, [])
  const current = useCallback((owner: number) => owns(owner) && liveAuth() === expectedAuth, [owns, expectedAuth])

  const load = useCallback(async () => {
    if (pending.current || liveAuth() !== expectedAuth) return
    const owner = lifetime.current, read = ++generation.current
    setState('loading'); setLoadError('')
    try {
      const loaded = await fetchAdministrators(expectedAuth)
      if (current(owner) && generation.current === read) { setAdministrators(loaded); setState('ready') }
    } catch (error) {
      if (current(owner) && generation.current === read) {
        if (denied(error)) onAccessDenied()
        else { setLoadError(message(error, 'Не удалось загрузить администраторов. Повторите попытку.')); setState('error') }
      }
    } finally {
      if (owns(owner) && generation.current === read && liveAuth() !== expectedAuth) {
        setLoadError('Не удалось обновить администраторов. Повторите загрузку.'); setState('error')
      }
    }
  }, [current, expectedAuth, onAccessDenied, owns])

  useEffect(() => {
    mounted.current = true
    lifetime.current++
    void load()
    return () => {
      mounted.current = false; lifetime.current++; generation.current++
      // Release only this mounted panel's busy state; a late response cannot release a new owner's operation.
      if (pending.current) { pending.current = false; onSavingChange(false) }
    }
  }, [load, onSavingChange])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || state !== 'ready' || liveAuth() !== expectedAuth) return
    const text = draft.trim(), id = Number(text)
    setNotice(''); setSaveError('')
    if (!/^\d{1,16}$/.test(text) || !Number.isSafeInteger(id) || id <= 0) {
      setFieldError('Укажите числовой Telegram ID аккаунта, без @username и ссылок.')
      input.current?.focus(); return
    }
    const telegramId = String(id), owner = lifetime.current
    setFieldError(''); pending.current = true; setSaving(true); onSavingChange(true)
    try {
      const result = await addAdministrator(telegramId, expectedAuth)
      if (!current(owner)) return
      setAdministrators(items => items.some(admin => admin.telegramId === telegramId)
        ? items.map(admin => admin.telegramId === telegramId ? result.administrator : admin)
        : [...items, result.administrator])
      setNotice(result.created ? `Администратор ${telegramId} добавлен.` : `Доступ для ${telegramId} уже выдан.`)
      setDraft('')
      requestAnimationFrame(() => { if (current(owner)) input.current?.focus() })
    } catch (error) {
      if (current(owner)) {
        if (denied(error)) onAccessDenied()
        else setSaveError(message(error, 'Не удалось добавить администратора. Повторите попытку.'))
      }
    } finally {
      if (owns(owner)) {
        pending.current = false; setSaving(false); onSavingChange(false)
        if (liveAuth() !== expectedAuth) setSaveError('Результат добавления не подтверждён. Обновите список или повторите тот же Telegram ID.')
      }
    }
  }

  return <section className="admin-access" aria-labelledby={`${prefix}-heading`}>
    <div className="admin-toolbar">
      <div className="admin-list-title"><h2 id={`${prefix}-heading`}>Администраторы</h2></div>
      <button type="button" className="admin-icon-button" aria-label="Обновить администраторов" disabled={saving || state === 'loading'} onClick={() => { void load() }}><RefreshCw size={18} aria-hidden="true" /></button>
    </div>
    <p className="admin-field-hint admin-access-note">Администратор получает полный доступ к управлению магазином.</p>
    {notice && <div className="admin-notice" role="status"><Check size={18} aria-hidden="true" /><p>{notice}</p></div>}
    {loadError && <div className="admin-error-banner" role="alert"><p>{loadError}</p><button type="button" className="admin-button" disabled={saving} onClick={() => { void load() }}>Повторить загрузку администраторов</button></div>}
    {state === 'loading' && <p className="admin-loading" role="status"><LoaderCircle size={17} className="admin-spinner" aria-hidden="true" />Загружаем администраторов…</p>}
    <div className="admin-access-layout">
      <form onSubmit={submit} noValidate aria-labelledby={`${prefix}-new`} aria-busy={saving}>
        <h3 id={`${prefix}-new`}>Новый администратор</h3>
        <div className="admin-field">
          <label htmlFor={`${prefix}-id`}>Telegram ID</label>
          <input ref={input} id={`${prefix}-id`} name="telegramId" inputMode="numeric" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" maxLength={16} required value={draft} disabled={saving || state !== 'ready'} aria-invalid={!!fieldError} aria-describedby={`${prefix}-hint${fieldError ? ` ${prefix}-error` : ''}`} onChange={event => { setDraft(event.target.value); setFieldError(''); setNotice('') }} />
          <span className="admin-field-hint" id={`${prefix}-hint`}>Числовой ID аккаунта, не @username.</span>
          {fieldError && <span className="admin-field-error" id={`${prefix}-error`} role="alert">{fieldError}</span>}
        </div>
        {saveError && <div className="admin-error-banner" role="alert"><p>{saveError}</p></div>}
        <button type="submit" className="admin-button admin-button-primary" disabled={saving || state !== 'ready'}>{saving ? <LoaderCircle size={17} className="admin-spinner" aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}{saving ? 'Добавляем…' : 'Добавить администратора'}</button>
      </form>
      <div>
        <h3>Доступ к магазину</h3>
        {administrators.length > 0 ? <ul className="admin-access-list" aria-label="Администраторы магазина" aria-busy={state === 'loading'}>
          {administrators.map(admin => <li key={admin.telegramId}><strong>ID {admin.telegramId}</strong><span>{admin.telegramId === String(currentUserId) ? 'Вы · ' : ''}{admin.source === 'server' ? 'Из настроек сервера' : 'Добавлен в админке'}</span></li>)}
        </ul> : state === 'ready' ? <p className="admin-field-hint">Нет администраторов</p> : null}
      </div>
    </div>
  </section>
}
