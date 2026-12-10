import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, LoaderCircle, Pencil, Plus, RefreshCw, X } from 'lucide-react'
import type { DistributorCode, DistributorCodeInput } from '../data/discounts'
import { normalizeDistributorCode, validDistributorCode } from '../data/discounts'
import { ApiError, fetchDistributorCodes, saveDistributorCode } from '../lib/api'

type DistributorCodesAdminProps = {
  onAccessDenied: () => void
  onSavingChange: (saving: boolean) => void
}
type LoadState = 'loading' | 'ready' | 'error'
type CodeDraft = { code: string; distributor: string; percent: string; maxUses: string; active: boolean }
type CodeField = 'code' | 'distributor' | 'percent' | 'maxUses'
type FieldErrors = Partial<Record<CodeField, string>>

const number = (value: number) => value.toLocaleString('ru-RU')
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
const isDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403)

function integerInRange(value: string, maximum: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : null
}

export function DistributorCodesAdmin({ onAccessDenied, onSavingChange }: DistributorCodesAdminProps) {
  const headingId = useId()
  const [codes, setCodes] = useState<DistributorCode[]>([])
  const [state, setState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<{ code: DistributorCode | null } | null>(null)
  const [saving, setSaving] = useState(false)
  const mounted = useRef(false)
  const mutationPending = useRef(false)
  const loading = useRef(false)
  const lastTrigger = useRef<HTMLButtonElement | null>(null)
  const restoreFocusAfterClose = useRef(false)

  const load = useCallback(async () => {
    if (loading.current) return
    loading.current = true
    setState('loading')
    setLoadError('')
    try {
      const loaded = await fetchDistributorCodes()
      if (mounted.current) { setCodes(loaded); setState('ready') }
    } catch (error) {
      if (!mounted.current) return
      if (isDenied(error)) onAccessDenied()
      else { setLoadError(message(error, 'Не удалось загрузить коды. Повторите попытку.')); setState('error') }
    } finally {
      loading.current = false
    }
  }, [onAccessDenied])

  useEffect(() => {
    mounted.current = true
    void load()
    return () => { mounted.current = false }
  }, [load])

  useLayoutEffect(() => {
    if (editor !== null || !restoreFocusAfterClose.current) return
    restoreFocusAfterClose.current = false
    if (lastTrigger.current?.isConnected) lastTrigger.current.focus({ preventScroll: true })
  }, [editor])

  function openEditor(code: DistributorCode | null, trigger: HTMLButtonElement) {
    lastTrigger.current = trigger
    setNotice('')
    setEditor({ code })
  }

  function closeEditor() {
    restoreFocusAfterClose.current = true
    setEditor(null)
  }

  async function save(input: DistributorCodeInput) {
    if (mutationPending.current) return
    mutationPending.current = true
    setSaving(true)
    onSavingChange(true)
    setNotice('')
    try {
      const saved = await saveDistributorCode(input, editor?.code?.id)
      if (!mounted.current) return
      // Only the server response supplies usage; editing never writes or resets it.
      setCodes(current => current.some(code => code.id === saved.id)
        ? current.map(code => code.id === saved.id ? saved : code)
        : [saved, ...current])
      setNotice(`Код ${saved.code} сохранён.`)
      closeEditor()
    } catch (error) {
      if (mounted.current && isDenied(error)) onAccessDenied()
      throw error
    } finally {
      mutationPending.current = false
      if (mounted.current) setSaving(false)
      onSavingChange(false)
    }
  }

  const controlsDisabled = state !== 'ready' || editor !== null

  return <section className="admin-codes" aria-labelledby={headingId}>
    <div className="admin-toolbar">
      <div className="admin-list-title"><h2 id={headingId}>Коды</h2>{state === 'ready' && <span>{codes.length}</span>}</div>
      <div className="admin-toolbar-actions">
        <button type="button" className="admin-icon-button admin-refresh" aria-label="Обновить коды" disabled={state === 'loading' || editor !== null} onClick={() => { setNotice(''); void load() }}><RefreshCw size={18} aria-hidden="true" /></button>
        <button type="button" className="admin-button admin-button-primary" disabled={controlsDisabled} onClick={event => openEditor(null, event.currentTarget)}><Plus size={18} aria-hidden="true" />Добавить код</button>
      </div>
    </div>
    <p className="admin-codes-note admin-field-hint">Один оформленный заказ — одна активация.</p>
    {notice && <div className="admin-notice" role="status"><Check size={18} aria-hidden="true" /><p>{notice}</p><button type="button" className="admin-icon-button" aria-label="Закрыть сообщение о коде" onClick={() => setNotice('')}><X size={17} aria-hidden="true" /></button></div>}
    {loadError && <div className="admin-error-banner" role="alert"><div><p>{loadError}</p>{codes.length > 0 && <p className="admin-muted">Показаны последние загруженные данные.</p>}</div><button type="button" className="admin-button" onClick={() => { void load() }}>Повторить загрузку кодов</button></div>}
    {state === 'loading' && <p className="admin-loading" role="status"><LoaderCircle size={17} className="admin-spinner" aria-hidden="true" />Загружаем коды…</p>}
    {editor && !editor.code && <DistributorCodeEditor key="new" code={null} saving={saving} onSave={save} onCancel={closeEditor} />}
    {state === 'ready' && codes.length === 0 && !editor && <div className="admin-codes-empty"><p>Пока нет кодов</p></div>}
    {codes.length > 0 && <ul className="admin-code-list" aria-label="Дистрибьюторские коды" aria-busy={state === 'loading'}>
      {codes.map(code => {
        const remaining = Math.max(0, code.maxUses - code.usedCount)
        const status = !code.active ? 'Отключён' : remaining === 0 ? 'Лимит исчерпан' : 'Активен'
        return <li className="admin-code-row" key={code.id}>
          <div className="admin-code-summary">
            <div className="admin-code-identity"><h3 data-localize={false}>{code.code}</h3>{code.distributor && <p data-localize={false}>{code.distributor}</p>}<span className={`admin-code-status${code.active && remaining > 0 ? ' admin-code-status-active' : ''}`}>{status}</span></div>
            <dl className="admin-code-metrics">
              <div><dt>Скидка</dt><dd>{number(code.percent)} %</dd></div>
              <div><dt>Активации</dt><dd>{number(code.usedCount)} / {number(code.maxUses)}<span>Осталось: {number(remaining)}</span></dd></div>
            </dl>
            <button type="button" className="admin-icon-button" aria-label={`Изменить код ${code.code}`} aria-expanded={editor?.code?.id === code.id} disabled={controlsDisabled} onClick={event => openEditor(code, event.currentTarget)}><Pencil size={18} aria-hidden="true" /></button>
          </div>
          {editor?.code?.id === code.id && <DistributorCodeEditor key={code.id} code={code} saving={saving} onSave={save} onCancel={closeEditor} />}
        </li>
      })}
    </ul>}
  </section>
}

function DistributorCodeEditor({ code, saving, onSave, onCancel }: {
  code: DistributorCode | null
  saving: boolean
  onSave: (input: DistributorCodeInput) => Promise<void>
  onCancel: () => void
}) {
  const prefix = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const saveErrorRef = useRef<HTMLDivElement>(null)
  const mounted = useRef(false)
  const [draft, setDraft] = useState<CodeDraft>(() => ({
    code: code?.code ?? '', distributor: code?.distributor ?? '', percent: code ? String(code.percent) : '',
    maxUses: code ? String(code.maxUses) : '', active: code?.active ?? true,
  }))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    mounted.current = true
    formRef.current?.querySelector<HTMLInputElement>(code ? '[name="distributor"]' : '[name="code"]')?.focus()
    return () => { mounted.current = false }
  }, [code])

  function update<K extends keyof CodeDraft>(field: K, value: CodeDraft[K]) {
    setDraft(current => ({ ...current, [field]: value }))
    setErrors(current => ({ ...current, [field]: undefined }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const nextErrors: FieldErrors = {}
    const normalizedCode = code?.code ?? normalizeDistributorCode(draft.code)
    const percent = integerInRange(draft.percent, 100)
    const maxUses = integerInRange(draft.maxUses, 1_000_000)
    if (!validDistributorCode(normalizedCode)) nextErrors.code = 'Укажите 3–32 символа: A–Z, 0–9, _ или -.'
    if (draft.distributor.trim().length > 120) nextErrors.distributor = 'Укажите до 120 символов.'
    if (percent === null) nextErrors.percent = 'Укажите целое число от 1 до 100.'
    if (maxUses === null) nextErrors.maxUses = 'Укажите целое число от 1 до 1 000 000.'
    else if (code && maxUses < code.usedCount) nextErrors.maxUses = `Лимит не может быть меньше числа активаций: ${number(code.usedCount)}.`
    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length || percent === null || maxUses === null) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    try {
      await onSave({ code: normalizedCode, distributor: draft.distributor.trim(), percent, maxUses, active: draft.active })
    } catch (error) {
      if (!mounted.current) return
      setSaveError(message(error, 'Не удалось сохранить код. Повторите попытку.'))
      requestAnimationFrame(() => saveErrorRef.current?.focus())
    }
  }

  const fieldId = (field: string) => `${prefix}-${field}`
  const describedBy = (field: CodeField) => `${fieldId(`${field}-hint`)}${errors[field] ? ` ${fieldId(`${field}-error`)}` : ''}`
  const fieldError = (field: CodeField) => errors[field] && <span className="admin-field-error" id={fieldId(`${field}-error`)}>{errors[field]}</span>

  return <form className="admin-code-editor" ref={formRef} onSubmit={submit} noValidate aria-labelledby={fieldId('heading')} aria-busy={saving}>
    <div className="admin-editor-heading"><h3 id={fieldId('heading')}>{code ? `Изменить код ${code.code}` : 'Новый код'}</h3></div>
    {code && <p className="admin-code-usage admin-field-hint">Использовано: {number(code.usedCount)} / {number(code.maxUses)}. Осталось: {number(Math.max(0, code.maxUses - code.usedCount))}.</p>}
    {saveError && <div className="admin-error-banner" role="alert" tabIndex={-1} ref={saveErrorRef}><p>{saveError}</p></div>}
    {Object.values(errors).some(Boolean) && <p className="admin-field-error admin-validation-summary" role="alert">Проверьте отмеченные поля. Код ещё не сохранён.</p>}
    <fieldset className="admin-editor-fields" disabled={saving}>
      <div className="admin-code-fields">
        <div className="admin-field"><label htmlFor={fieldId('code')}>Код</label><input id={fieldId('code')} name="code" value={draft.code} readOnly={!!code} onChange={event => update('code', event.target.value.toUpperCase())} maxLength={32} required autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-invalid={!!errors.code} aria-describedby={describedBy('code')} /><span className="admin-field-hint" id={fieldId('code-hint')}>{code ? 'Код нельзя изменить.' : '3–32 символа: A–Z, 0–9, _ и -.'}</span>{fieldError('code')}</div>
        <div className="admin-field"><label htmlFor={fieldId('distributor')}>Дистрибьютор</label><input id={fieldId('distributor')} name="distributor" value={draft.distributor} onChange={event => update('distributor', event.target.value)} maxLength={120} autoComplete="off" aria-invalid={!!errors.distributor} aria-describedby={describedBy('distributor')} /><span className="admin-field-hint" id={fieldId('distributor-hint')}>Необязательно · до 120 символов</span>{fieldError('distributor')}</div>
        <div className="admin-field"><label htmlFor={fieldId('percent')}>Скидка, %</label><input id={fieldId('percent')} name="percent" value={draft.percent} onChange={event => update('percent', event.target.value)} inputMode="numeric" maxLength={10} required autoComplete="off" aria-invalid={!!errors.percent} aria-describedby={describedBy('percent')} /><span className="admin-field-hint" id={fieldId('percent-hint')}>От 1 до 100</span>{fieldError('percent')}</div>
        <div className="admin-field"><label htmlFor={fieldId('maxUses')}>Лимит активаций</label><input id={fieldId('maxUses')} name="maxUses" value={draft.maxUses} onChange={event => update('maxUses', event.target.value)} inputMode="numeric" maxLength={10} required autoComplete="off" aria-invalid={!!errors.maxUses} aria-describedby={describedBy('maxUses')} /><span className="admin-field-hint" id={fieldId('maxUses-hint')}>От {number(Math.max(1, code?.usedCount ?? 1))} до 1 000 000</span>{fieldError('maxUses')}</div>
      </div>
      <label className="admin-checkbox"><input type="checkbox" checked={draft.active} onChange={event => update('active', event.target.checked)} /><span>Код активен</span></label>
    </fieldset>
    <div className="admin-form-footer"><div><button type="button" className="admin-button" disabled={saving} onClick={onCancel}>Отмена</button><button type="submit" className="admin-button admin-button-primary" disabled={saving}>{saving ? <LoaderCircle size={17} className="admin-spinner" aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}{saving ? 'Сохранение…' : 'Сохранить код'}</button></div></div>
  </form>
}
