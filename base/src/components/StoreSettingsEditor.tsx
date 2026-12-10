import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, LoaderCircle, Plus, Trash2, Undo2 } from 'lucide-react'
import { pairCountForms, productCountForms, supportContactsOf } from '../data/settings'
import type { CategoryRename, CountForms, FaqItem, StoreSettings, SupportContact } from '../data/settings'
import { categoryCountForms, formatCount } from '../lib/counts'
import { ApiError } from '../lib/api'
import { normalizeTelegramUsername, validOrderPhone, validTelegramUsername } from '../data/orders'

const unitPresets: { id: string; label: string; forms: CountForms }[] = [
  { id: 'products', label: 'Товары', forms: productCountForms },
  { id: 'pairs', label: 'Пары', forms: pairCountForms },
  { id: 'pieces', label: 'Штуки', forms: ['штука', 'штуки', 'штук'] },
  { id: 'jackets', label: 'Куртки', forms: ['куртка', 'куртки', 'курток'] },
]
type CategoryDraft = { id: string; original: string | null; name: string; forms: CountForms; preset: string }
type LoyaltyLevelDraft = { id: string; name: string; minimumSpend: string; discountPercent: string }
type SettingsDraft = { catalogAllLabel: string; categories: CategoryDraft[]; pickupAddress: string; pickupHours: string; welcomeMessage: string; loyaltyProgram: { enabled: boolean; levels: LoyaltyLevelDraft[] }; faqItems: FaqItem[]; returnPolicyText: string; supportContacts: SupportContact[] }
type SettingsErrors = Record<string, string | undefined>
type StoreSettingsEditorProps = {
  settings: StoreSettings
  saving: boolean
  onSave: (settings: StoreSettings, categoryRenames: CategoryRename[], requestId: string) => Promise<StoreSettings>
  onCancel: () => void
}

function toDraft(settings: StoreSettings): SettingsDraft {
  return {
    catalogAllLabel: settings.catalogAllLabel,
    categories: settings.categories.map((name, index) => {
      const forms = [...categoryCountForms(settings, name)] as CountForms
      return { id: `saved-${index}`, original: name, name, forms, preset: unitPresets.find(preset => preset.forms.every((form, i) => form === forms[i]))?.id ?? 'custom' }
    }),
    pickupAddress: settings.pickupAddress,
    pickupHours: settings.pickupHours,
    welcomeMessage: settings.welcomeMessage,
    loyaltyProgram: {
      enabled: settings.loyaltyProgram.enabled,
      levels: settings.loyaltyProgram.levels.map(level => ({
        id: level.id, name: level.name, minimumSpend: String(level.minimumSpend), discountPercent: String(level.discountPercent),
      })),
    },
    faqItems: settings.faqItems.map(item => ({ ...item })),
    returnPolicyText: settings.returnPolicyText,
    supportContacts: supportContactsOf(settings).map(contact => ({ ...contact })),
  }
}

const normalized = (value: string) => value.trim().toLocaleLowerCase('ru')
const hasControlCharacters = (value: string) => /[\u0000-\u001f\u007f-\u009f]/.test(value)

export function StoreSettingsEditor({ settings, saving, onSave, onCancel }: StoreSettingsEditorProps) {
  const prefix = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const nextId = useRef(0)
  // Background reads must not attach a fresh revision to an older dirty draft.
  const base = useRef(settings)
  const submitting = useRef(false)
  const pending = useRef<{ settings: StoreSettings; categoryRenames: CategoryRename[]; requestId: string } | null>(null)
  const [retryPending, setRetryPending] = useState(false)
  const [draft, setDraft] = useState(() => toDraft(settings))
  const [removed, setRemoved] = useState<{ row: CategoryDraft; index: number }[]>([])
  const [errors, setErrors] = useState<SettingsErrors>({})
  const [saveError, setSaveError] = useState('')
  const [listNotice, setListNotice] = useState('')

  function update(field: Exclude<keyof SettingsDraft, 'categories' | 'loyaltyProgram' | 'faqItems' | 'supportContacts'>, value: string) {
    setDraft(current => ({ ...current, [field]: value }))
    setErrors(current => ({ ...current, [field]: undefined }))
  }

  function updateFaqItem(id: string, patch: Partial<Pick<FaqItem, 'question' | 'answer'>>) {
    setDraft(current => ({ ...current, faqItems: current.faqItems.map(item => item.id === id ? { ...item, ...patch } : item) }))
    setErrors(current => ({ ...current, [`faq-${id}`]: undefined, faqItems: undefined }))
  }

  function addFaqItem() {
    const id = crypto.randomUUID()
    setDraft(current => ({ ...current, faqItems: [...current.faqItems, { id, question: '', answer: '' }] }))
    setErrors(current => ({ ...current, faqItems: undefined }))
    requestAnimationFrame(() => document.getElementById(`${prefix}-faq-${id}-question`)?.focus())
  }

  function removeFaqItem(id: string) {
    setDraft(current => ({ ...current, faqItems: current.faqItems.filter(item => item.id !== id) }))
    setErrors(current => ({ ...current, [`faq-${id}`]: undefined, faqItems: undefined }))
  }

  function updateSupportContact(id: string, patch: Partial<Pick<SupportContact, 'type' | 'value'>>) {
    setDraft(current => ({ ...current, supportContacts: current.supportContacts.map(contact => contact.id === id ? { ...contact, ...patch } : contact) }))
    setErrors(current => ({ ...current, [`support-${id}`]: undefined }))
  }

  function addSupportContact() {
    const contact = { id: crypto.randomUUID(), type: 'telegram' as const, value: '' }
    setDraft(current => ({ ...current, supportContacts: [...current.supportContacts, contact] }))
    setErrors(current => ({ ...current, supportContacts: undefined }))
    requestAnimationFrame(() => document.getElementById(`${prefix}-support-${contact.id}-value`)?.focus())
  }

  function removeSupportContact(id: string) {
    const index = draft.supportContacts.findIndex(contact => contact.id === id)
    const next = draft.supportContacts[index + 1] ?? draft.supportContacts[index - 1]
    setDraft(current => ({ ...current, supportContacts: current.supportContacts.filter(contact => contact.id !== id) }))
    setErrors(current => ({ ...current, [`support-${id}`]: undefined, supportContacts: undefined }))
    requestAnimationFrame(() => {
      const target = next
        ? document.getElementById(`${prefix}-support-${next.id}-value`)
        : document.getElementById(`${prefix}-add-support-contact`)
      target?.focus()
    })
  }

  function updateLoyaltyLevel(id: string, patch: Partial<LoyaltyLevelDraft>) {
    setDraft(current => ({ ...current, loyaltyProgram: {
      ...current.loyaltyProgram,
      levels: current.loyaltyProgram.levels.map(level => level.id === id ? { ...level, ...patch } : level),
    } }))
    setErrors(current => ({ ...current, [`level-${id}`]: undefined, loyaltyProgram: undefined }))
  }

  function addLoyaltyLevel() {
    const id = crypto.randomUUID()
    setDraft(current => ({ ...current, loyaltyProgram: {
      ...current.loyaltyProgram,
      levels: [...current.loyaltyProgram.levels, { id, name: '', minimumSpend: '', discountPercent: '' }],
    } }))
    setErrors(current => ({ ...current, loyaltyProgram: undefined }))
    requestAnimationFrame(() => document.getElementById(`${prefix}-loyalty-${id}-name`)?.focus())
  }

  function removeLoyaltyLevel(id: string) {
    setDraft(current => ({ ...current, loyaltyProgram: {
      ...current.loyaltyProgram,
      levels: current.loyaltyProgram.levels.filter(level => level.id !== id),
    } }))
    setErrors(current => ({ ...current, [`level-${id}`]: undefined, loyaltyProgram: undefined }))
  }

  function updateCategory(id: string, patch: Partial<CategoryDraft>) {
    setDraft(current => ({ ...current, categories: current.categories.map(row => row.id === id ? { ...row, ...patch } : row) }))
    setErrors(current => ({ ...current, [id]: undefined }))
  }

  function focusCategory(id: string) {
    requestAnimationFrame(() => document.getElementById(`${prefix}-${id}-name`)?.focus())
  }

  function addCategory() {
    const id = `new-${nextId.current++}`
    setDraft(current => ({ ...current, categories: [...current.categories, { id, original: null, name: '', forms: [...productCountForms], preset: 'products' }] }))
    setErrors(current => ({ ...current, categories: undefined }))
    focusCategory(id)
  }

  function moveCategory(index: number, delta: number) {
    const categories = [...draft.categories]
    const [row] = categories.splice(index, 1)
    categories.splice(index + delta, 0, row)
    setDraft(current => ({ ...current, categories }))
    setListNotice(`«${row.name || 'Новая категория'}»: позиция ${index + delta + 1} из ${categories.length}.`)
    // A boundary move disables its arrow; keep keyboard focus on the moved row.
    focusCategory(row.id)
  }

  function removeCategory(index: number) {
    const row = draft.categories[index]
    setRemoved(current => [...current, { row, index }])
    setDraft(current => ({ ...current, categories: current.categories.filter(item => item.id !== row.id) }))
    setErrors(current => ({ ...current, [row.id]: undefined }))
    const next = draft.categories[index + 1] ?? draft.categories[index - 1]
    if (next) focusCategory(next.id)
    else requestAnimationFrame(() => document.getElementById(`${prefix}-add-category`)?.focus())
  }

  function restoreCategory(id: string) {
    const entry = removed.find(item => item.row.id === id)!
    setDraft(current => {
      const categories = [...current.categories]
      categories.splice(Math.min(entry.index, categories.length), 0, entry.row)
      return { ...current, categories }
    })
    setRemoved(current => current.filter(item => item.row.id !== id))
    setErrors(current => ({ ...current, categories: undefined }))
    focusCategory(id)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || submitting.current) return
    if (!pending.current) {
      const nextErrors: SettingsErrors = {}
      if (!draft.catalogAllLabel.trim() || hasControlCharacters(draft.catalogAllLabel)) nextErrors.catalogAllLabel = 'Укажите название общей вкладки одной строкой.'
      if (draft.welcomeMessage.length > 3500 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(draft.welcomeMessage)) nextErrors.welcomeMessage = 'Введите текст до 3500 символов без управляющих символов.'
      if (!draft.categories.length) nextErrors.categories = 'Добавьте хотя бы одну категорию.'
      for (const row of draft.categories) {
        if (!row.name.trim() || hasControlCharacters(row.name)) nextErrors[row.id] = 'Укажите название категории одной строкой.'
        else if (draft.categories.some(other => other.id !== row.id && normalized(other.name) === normalized(row.name))) nextErrors[row.id] = 'Названия категорий не должны повторяться.'
        else if (normalized(row.name) === normalized(draft.catalogAllLabel)) nextErrors[row.id] = 'Название совпадает с общей вкладкой. Выберите другое.'
        else if (row.forms.some(form => !form.trim() || form.trim().length > 40 || hasControlCharacters(form))) nextErrors[row.id] = 'Заполните три формы счёта, до 40 символов каждая.'
      }
      if (draft.loyaltyProgram.enabled && draft.loyaltyProgram.levels.length === 0) nextErrors.loyaltyProgram = 'Добавьте хотя бы один уровень или выключите программу.'
      let previousMinimumSpend = -1
      for (const level of draft.loyaltyProgram.levels) {
        const key = `level-${level.id}`
        const minimumSpend = Number(level.minimumSpend)
        const discountPercent = Number(level.discountPercent)
        if (!level.name.trim() || level.name.trim().length > 40 || hasControlCharacters(level.name)) {
          nextErrors[key] = 'Укажите название уровня до 40 символов.'
        } else if (draft.loyaltyProgram.levels.some(other => other.id !== level.id && normalized(other.name) === normalized(level.name))) {
          nextErrors[key] = 'Названия уровней не должны повторяться.'
        } else if (!level.minimumSpend.trim() || !Number.isFinite(minimumSpend) || minimumSpend < 0 || minimumSpend > 1_000_000_000
          || Math.abs(minimumSpend * 100 - Math.round(minimumSpend * 100)) >= 0.000001) {
          nextErrors[key] = 'Укажите порог от 0 до 1 000 000 000 ₽, не более двух знаков после запятой.'
        } else if (Math.round(minimumSpend * 100) <= previousMinimumSpend) {
          nextErrors[key] = 'Порог следующего уровня должен быть выше предыдущего.'
        } else if (!level.discountPercent.trim() || !Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
          nextErrors[key] = 'Укажите целую скидку от 0 до 100%.'
        }
        if (Number.isFinite(minimumSpend)) previousMinimumSpend = Math.round(minimumSpend * 100)
      }
      if (draft.faqItems.length > 20) nextErrors.faqItems = 'Можно настроить не более 20 вопросов.'
      if (new Set(draft.faqItems.map(item => normalized(item.question))).size !== draft.faqItems.length) nextErrors.faqItems = 'Вопросы не должны повторяться.'
      for (const item of draft.faqItems) {
        if (!item.question.trim() || item.question.trim().length > 120 || hasControlCharacters(item.question)
          || !item.answer.trim() || item.answer.trim().length > 2000 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(item.answer)) {
          nextErrors[`faq-${item.id}`] = 'Заполните вопрос (до 120 символов) и ответ (до 2000 символов).'
        }
      }
      if (draft.returnPolicyText.length > 2000 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(draft.returnPolicyText)) nextErrors.returnPolicyText = 'Введите текст до 2000 символов без управляющих символов.'
      const seenSupportContacts = new Set<string>()
      for (const contact of draft.supportContacts) {
        if (!contact.value.trim()) continue
        if (contact.type === 'telegram' && !validTelegramUsername(contact.value)) {
          nextErrors[`support-${contact.id}`] = 'Укажите Telegram @username без ссылки и пробелов.'
          continue
        }
        if (contact.type === 'phone' && !validOrderPhone(contact.value)) {
          nextErrors[`support-${contact.id}`] = 'Укажите телефон с кодом страны или города.'
          continue
        }
        const key = `${contact.type}:${contact.type === 'telegram' ? contact.value.trim().replace(/^@/, '').toLowerCase() : contact.value.replace(/\D/g, '')}`
        if (seenSupportContacts.has(key)) nextErrors[`support-${contact.id}`] = 'Этот контакт уже добавлен.'
        else seenSupportContacts.add(key)
      }
      if (draft.supportContacts.length > 20) nextErrors.supportContacts = 'Можно добавить не более 20 контактов.'
      setErrors(nextErrors)
      setSaveError('')
      if (Object.keys(nextErrors).length) {
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
        return
      }
      const categoryRenames = draft.categories.flatMap(row => row.original !== null && row.original !== row.name.trim() ? [{ from: row.original, to: row.name.trim() }] : [])
      const supportContacts = draft.supportContacts.filter(contact => contact.value.trim()).map(contact => ({
        ...contact,
        value: contact.type === 'telegram' ? normalizeTelegramUsername(contact.value) : contact.value.trim(),
      }))
      pending.current = { settings: {
        ...base.current,
        catalogAllLabel: draft.catalogAllLabel.trim(),
        categories: draft.categories.map(row => row.name.trim()),
        categoryUnits: Object.fromEntries(draft.categories.map(row => [row.name.trim(), row.forms.map(form => form.trim()) as CountForms])),
        pickupAddress: draft.pickupAddress.trim(),
        pickupHours: draft.pickupHours.trim(),
        welcomeMessage: draft.welcomeMessage.trim(),
        loyaltyProgram: {
          enabled: draft.loyaltyProgram.enabled,
          levels: draft.loyaltyProgram.levels.map(level => ({
            id: level.id,
            name: level.name.trim(),
            minimumSpend: Number(level.minimumSpend),
            discountPercent: Number(level.discountPercent),
          })),
        },
        faqItems: draft.faqItems.map(item => ({ ...item, question: item.question.trim(), answer: item.answer.trim() })),
        returnPolicyText: draft.returnPolicyText.trim(),
        supportContacts,
        supportTelegram: supportContacts.find(contact => contact.type === 'telegram')?.value ?? '',
        supportPhone: supportContacts.find(contact => contact.type === 'phone')?.value ?? '',
      }, categoryRenames, requestId: crypto.randomUUID() }
    }
    submitting.current = true
    setRetryPending(true)
    setSaveError('')
    try {
      const attempt = pending.current
      const saved = await onSave(attempt.settings, attempt.categoryRenames, attempt.requestId)
      base.current = saved
      setDraft(toDraft(saved))
      setRemoved([])
      setErrors({})
      pending.current = null
      setRetryPending(false)
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        pending.current = null
        setRetryPending(false)
      }
      setSaveError(error instanceof Error ? error.message : 'Не удалось сохранить настройки. Повторите попытку.')
    } finally {
      submitting.current = false
    }
  }

  return <form className="admin-settings-editor" ref={formRef} onSubmit={submit} noValidate aria-labelledby={`${prefix}-heading`} aria-busy={saving}>
    <div className="admin-editor-heading"><h2 id={`${prefix}-heading`}>Настройки магазина</h2></div>
    {saveError && <div className="admin-error-banner" role="alert"><p>{saveError}</p></div>}
    {retryPending && !saving && <p className="admin-field-hint" role="status">Результат сохранения не подтверждён. Повтор отправит прежние настройки.</p>}
    {Object.values(errors).some(Boolean) && <p className="admin-field-error admin-validation-summary" role="alert">Проверьте отмеченные поля. Настройки ещё не сохранены.</p>}
    <fieldset className="admin-editor-fields" disabled={saving || retryPending}>
      <div className="admin-settings-grid">
        <section className="admin-settings-section admin-categories-section" aria-labelledby={`${prefix}-categories`}>
          <h3 id={`${prefix}-categories`}>Вкладки каталога</h3>
          <div className="admin-field admin-all-category"><label htmlFor={`${prefix}-all-label`}>Название общей вкладки <span aria-hidden="true">*</span></label><input id={`${prefix}-all-label`} value={draft.catalogAllLabel} maxLength={60} required autoComplete="off" onChange={event => update('catalogAllLabel', event.target.value)} aria-invalid={!!errors.catalogAllLabel} aria-describedby={`${prefix}-all-hint${errors.catalogAllLabel ? ` ${prefix}-all-error` : ''}`} /><span className="admin-field-hint" id={`${prefix}-all-hint`}>Показывает все категории. Например, «Все товары».</span>{errors.catalogAllLabel && <span className="admin-field-error" id={`${prefix}-all-error`}>{errors.catalogAllLabel}</span>}</div>
          <p className="admin-field-hint admin-category-hint">При переименовании товары сохранятся в категории. Перед удалением перенесите их в другую.</p>
          <ol className="admin-category-list" aria-label="Порядок категорий">
            {draft.categories.map((row, index) => <li key={row.id} className="admin-category-row">
              <div className="admin-category-fields">
                <div className="admin-field"><label htmlFor={`${prefix}-${row.id}-name`}>Название категории <span className="admin-sr-only">{index + 1}</span></label><input id={`${prefix}-${row.id}-name`} value={row.name} maxLength={60} required autoComplete="off" onChange={event => updateCategory(row.id, { name: event.target.value })} aria-invalid={!!errors[row.id]} aria-describedby={errors[row.id] ? `${prefix}-${row.id}-error` : undefined} /></div>
                <div className="admin-field"><label htmlFor={`${prefix}-${row.id}-unit`}>Единица счёта <span className="admin-sr-only">{index + 1}</span></label><div className="admin-select-wrap"><select id={`${prefix}-${row.id}-unit`} value={row.preset} onChange={event => { const preset = unitPresets.find(item => item.id === event.target.value); updateCategory(row.id, { preset: event.target.value, ...(preset ? { forms: [...preset.forms] } : {}) }) }}>{unitPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}<option value="custom">Свои формы</option></select><ChevronDown size={16} aria-hidden="true" /></div></div>
              </div>
              <div className="admin-category-actions">
                <button type="button" className="admin-icon-button" aria-label={`Поднять «${row.name || 'Новая категория'}»`} disabled={index === 0} onClick={() => moveCategory(index, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
                <button type="button" className="admin-icon-button" aria-label={`Опустить «${row.name || 'Новая категория'}»`} disabled={index === draft.categories.length - 1} onClick={() => moveCategory(index, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
                <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить категорию «${row.name || 'Новая категория'}»`} onClick={() => removeCategory(index)}><Trash2 size={17} aria-hidden="true" /></button>
              </div>
              {row.preset === 'custom' && <div className="admin-unit-forms">{(['Для 1', 'Для 2–4', 'Для 5 и 0'] as const).map((label, formIndex) => <div className="admin-field" key={label}><label htmlFor={`${prefix}-${row.id}-form-${formIndex}`}>{label} <span className="admin-sr-only">категории {index + 1}</span></label><input id={`${prefix}-${row.id}-form-${formIndex}`} value={row.forms[formIndex]} maxLength={40} required onChange={event => { const forms = [...row.forms] as CountForms; forms[formIndex] = event.target.value; updateCategory(row.id, { forms }) }} aria-invalid={!!errors[row.id]} aria-describedby={errors[row.id] ? `${prefix}-${row.id}-error` : undefined} /></div>)}</div>}
              <p className="admin-field-hint admin-unit-preview" aria-label={`Пример счёта: ${row.name || 'Новая категория'}`}>{[1, 2, 5].map(quantity => formatCount(quantity, row.forms.map(form => form.trim() || '…') as CountForms)).join(' · ')}</p>
              {errors[row.id] && <p className="admin-field-error admin-category-error" id={`${prefix}-${row.id}-error`}>{errors[row.id]}</p>}
            </li>)}
          </ol>
          {errors.categories && <p className="admin-field-error">{errors.categories}</p>}
          {removed.length > 0 && <div className="admin-removed-categories">{removed.map(({ row }) => <button key={row.id} type="button" className="admin-text-button" onClick={() => restoreCategory(row.id)} disabled={draft.categories.length >= 30}><Undo2 size={15} aria-hidden="true" />Вернуть «{row.name || 'Новую категорию'}»</button>)}</div>}
          <button id={`${prefix}-add-category`} type="button" className="admin-button" onClick={addCategory} disabled={draft.categories.length >= 30}><Plus size={17} aria-hidden="true" />Добавить категорию</button>
          {draft.categories.length >= 30 && <p className="admin-field-hint">Достигнут предел: 30 категорий.</p>}
          <p className="admin-sr-only" role="status">{listNotice}</p>
        </section>
        <section className="admin-settings-section admin-pickup-settings" aria-labelledby={`${prefix}-pickup`}><h3 id={`${prefix}-pickup`}>Самовывоз и примерка</h3><div className="admin-field"><label htmlFor={`${prefix}-pickup-address`}>Адрес пункта примерки</label><textarea id={`${prefix}-pickup-address`} value={draft.pickupAddress} maxLength={300} rows={3} onChange={event => update('pickupAddress', event.target.value)} /><span className="admin-field-hint">Без адреса самовывоз недоступен при оформлении.</span></div><div className="admin-field"><label htmlFor={`${prefix}-pickup-hours`}>Часы работы</label><input id={`${prefix}-pickup-hours`} value={draft.pickupHours} maxLength={120} onChange={event => update('pickupHours', event.target.value)} placeholder="Например, ежедневно 10:00–20:00" /></div></section>
        <section className="admin-settings-section" aria-labelledby={`${prefix}-telegram-welcome`}><h3 id={`${prefix}-telegram-welcome`}>Ответ бота</h3><div className="admin-field"><label htmlFor={`${prefix}-welcome-message`}>Сообщение при запуске</label><textarea id={`${prefix}-welcome-message`} value={draft.welcomeMessage} maxLength={3500} rows={4} onChange={event => update('welcomeMessage', event.target.value)} aria-invalid={!!errors.welcomeMessage} aria-describedby={`${prefix}-welcome-hint${errors.welcomeMessage ? ` ${prefix}-welcome-error` : ''}`} /><span className="admin-field-hint" id={`${prefix}-welcome-hint`}>Отправляется в ответ на /start вместе с кнопками магазина и приглашения. Пустое поле отключает ответ.</span>{errors.welcomeMessage && <span className="admin-field-error" id={`${prefix}-welcome-error`}>{errors.welcomeMessage}</span>}</div></section>
        <section className="admin-settings-section admin-loyalty-settings" aria-labelledby={`${prefix}-loyalty-heading`}>
          <h3 id={`${prefix}-loyalty-heading`}>Уровни и скидки</h3>
          <label className="admin-loyalty-toggle"><input type="checkbox" checked={draft.loyaltyProgram.enabled} onChange={event => {
            setDraft(current => ({ ...current, loyaltyProgram: { ...current.loyaltyProgram, enabled: event.target.checked } }))
            setErrors(current => ({ ...current, loyaltyProgram: undefined }))
          }} /><span>Включить программу уровней</span></label>
          <p className="admin-field-hint admin-loyalty-hint">Уровень определяется по заказам, которые администратор отметил завершёнными и оплаченными после примерки. Применяется большая из скидок; при равном проценте выбирается уровень.</p>
          {errors.loyaltyProgram && <p className="admin-field-error" role="alert">{errors.loyaltyProgram}</p>}
          <ol className="admin-loyalty-level-list" aria-label="Уровни программы">
            {draft.loyaltyProgram.levels.map((level, index) => <li className="admin-loyalty-level" key={level.id}>
              <div className="admin-loyalty-level-fields">
                <div className="admin-field"><label htmlFor={`${prefix}-loyalty-${level.id}-name`}>Название уровня</label><input id={`${prefix}-loyalty-${level.id}-name`} value={level.name} maxLength={40} onChange={event => updateLoyaltyLevel(level.id, { name: event.target.value })} aria-invalid={!!errors[`level-${level.id}`]} /></div>
                <div className="admin-field"><label htmlFor={`${prefix}-loyalty-${level.id}-minimum`}>Сумма покупок от, ₽</label><input id={`${prefix}-loyalty-${level.id}-minimum`} type="number" inputMode="decimal" min="0" max="1000000000" step="0.01" value={level.minimumSpend} onChange={event => updateLoyaltyLevel(level.id, { minimumSpend: event.target.value })} aria-invalid={!!errors[`level-${level.id}`]} /></div>
                <div className="admin-field"><label htmlFor={`${prefix}-loyalty-${level.id}-percent`}>Скидка, %</label><input id={`${prefix}-loyalty-${level.id}-percent`} type="number" inputMode="numeric" min="0" max="100" step="1" value={level.discountPercent} onChange={event => updateLoyaltyLevel(level.id, { discountPercent: event.target.value })} aria-invalid={!!errors[`level-${level.id}`]} /></div>
              </div>
              <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить уровень ${level.name || index + 1}`} onClick={() => removeLoyaltyLevel(level.id)}><Trash2 size={17} aria-hidden="true" /></button>
              {errors[`level-${level.id}`] && <p className="admin-field-error admin-loyalty-level-error">{errors[`level-${level.id}`]}</p>}
            </li>)}
          </ol>
          <button type="button" className="admin-button" onClick={addLoyaltyLevel} disabled={draft.loyaltyProgram.levels.length >= 10}><Plus size={17} aria-hidden="true" />Добавить уровень</button>
          {draft.loyaltyProgram.levels.length >= 10 && <p className="admin-field-hint">Можно настроить до 10 уровней.</p>}
        </section>
        <section className="admin-settings-section admin-faq-settings" aria-labelledby={`${prefix}-faq-heading`}>
          <h3 id={`${prefix}-faq-heading`}>Частые вопросы</h3>
          <p className="admin-field-hint">Редактируйте вопрос и ответ, которые покупатель увидит при раскрытии строки в разделе «Чат с магазином».</p>
          {errors.faqItems && <p className="admin-field-error" role="alert">{errors.faqItems}</p>}
          <ol className="admin-faq-list" aria-label="Вопросы и ответы магазина">
            {draft.faqItems.map((item, index) => <li className="admin-faq-item" key={item.id}>
              <div className="admin-faq-fields">
                <div className="admin-field"><label htmlFor={`${prefix}-faq-${item.id}-question`}>Вопрос {index + 1}</label><input id={`${prefix}-faq-${item.id}-question`} value={item.question} maxLength={120} onChange={event => updateFaqItem(item.id, { question: event.target.value })} aria-invalid={!!errors[`faq-${item.id}`]} /></div>
                <div className="admin-field"><label htmlFor={`${prefix}-faq-${item.id}-answer`}>Ответ</label><textarea id={`${prefix}-faq-${item.id}-answer`} value={item.answer} maxLength={2000} rows={3} onChange={event => updateFaqItem(item.id, { answer: event.target.value })} aria-invalid={!!errors[`faq-${item.id}`]} /></div>
              </div>
              <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить вопрос ${item.question || index + 1}`} onClick={() => removeFaqItem(item.id)}><Trash2 size={17} aria-hidden="true" /></button>
              {errors[`faq-${item.id}`] && <p className="admin-field-error admin-faq-error">{errors[`faq-${item.id}`]}</p>}
            </li>)}
          </ol>
          <button type="button" className="admin-button" onClick={addFaqItem} disabled={draft.faqItems.length >= 20}><Plus size={17} aria-hidden="true" />Добавить вопрос</button>
          {draft.faqItems.length >= 20 && <p className="admin-field-hint">Можно настроить до 20 вопросов.</p>}
          <div className="admin-field admin-return-policy"><label htmlFor={`${prefix}-return-policy`}>Текст «Обмен и возврат»</label><textarea id={`${prefix}-return-policy`} value={draft.returnPolicyText} maxLength={2000} rows={3} onChange={event => update('returnPolicyText', event.target.value)} aria-invalid={!!errors.returnPolicyText} />{errors.returnPolicyText && <p className="admin-field-error">{errors.returnPolicyText}</p>}</div>
        </section>
        <section className="admin-settings-section admin-support-settings" aria-labelledby={`${prefix}-support-heading`}>
          <h3 id={`${prefix}-support-heading`}>Поддержка</h3>
          <p className="admin-field-hint">Контакты появятся в разделе «Чат с магазином».</p>
          {errors.supportContacts && <p className="admin-field-error" role="alert">{errors.supportContacts}</p>}
          <ol className="admin-support-contact-list" aria-label="Контакты поддержки магазина">
            {draft.supportContacts.map((contact, index) => <li className="admin-support-contact-row" key={contact.id}>
              <div className="admin-support-contact-fields">
                <div className="admin-field"><label htmlFor={`${prefix}-support-${contact.id}-type`}>Тип контакта <span className="admin-sr-only">{index + 1}</span></label><div className="admin-select-wrap"><select id={`${prefix}-support-${contact.id}-type`} aria-label={`Тип контакта ${index + 1}`} value={contact.type} onChange={event => updateSupportContact(contact.id, { type: event.target.value as SupportContact['type'] })}><option value="telegram">Telegram</option><option value="phone">Телефон</option></select><ChevronDown size={16} aria-hidden="true" /></div></div>
                <div className="admin-field"><label htmlFor={`${prefix}-support-${contact.id}-value`}>{contact.type === 'telegram' ? 'Telegram @username' : 'Телефон'} <span className="admin-sr-only">{index + 1}</span></label><input id={`${prefix}-support-${contact.id}-value`} aria-label={`Контакт ${index + 1}: ${contact.type === 'telegram' ? 'Telegram @username' : 'Телефон'}`} type={contact.type === 'phone' ? 'tel' : 'text'} inputMode={contact.type === 'phone' ? 'tel' : undefined} autoComplete={contact.type === 'phone' ? 'tel' : 'off'} autoCapitalize="none" autoCorrect="off" value={contact.value} maxLength={contact.type === 'telegram' ? 33 : 40} placeholder={contact.type === 'telegram' ? '@username' : '+7 999 123-45-67'} onChange={event => updateSupportContact(contact.id, { value: event.target.value })} aria-invalid={!!errors[`support-${contact.id}`]} aria-describedby={errors[`support-${contact.id}`] ? `${prefix}-support-${contact.id}-error` : undefined} />{errors[`support-${contact.id}`] && <p className="admin-field-error" id={`${prefix}-support-${contact.id}-error`}>{errors[`support-${contact.id}`]}</p>}</div>
              </div>
              <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить контакт ${index + 1}`} onClick={() => removeSupportContact(contact.id)}><Trash2 size={17} aria-hidden="true" /></button>
            </li>)}
          </ol>
          <button id={`${prefix}-add-support-contact`} type="button" className="admin-button" onClick={addSupportContact} disabled={draft.supportContacts.length >= 20}><Plus size={17} aria-hidden="true" />Добавить контакт</button>
          {draft.supportContacts.length >= 20 && <p className="admin-field-hint">Можно добавить не более 20 контактов.</p>}
        </section>
      </div>
    </fieldset>
    <div className="admin-form-footer"><div><button type="button" className="admin-button" disabled={saving} onClick={onCancel}>К товарам</button><button type="submit" className="admin-button admin-button-primary" disabled={saving}>{saving ? <LoaderCircle className="admin-spinner" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}{saving ? 'Сохранение…' : retryPending ? 'Повторить сохранение' : 'Сохранить настройки'}</button></div></div>
  </form>
}
