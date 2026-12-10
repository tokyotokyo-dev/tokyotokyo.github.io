import { useRef } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { MAX_SIZE_GUIDE_COLUMNS, MAX_SIZE_GUIDE_NOTE, MAX_SIZE_GUIDE_TEXT, readSizeGuideDraft, sizeGuideDraft } from '../lib/sizeGuide'
import type { SizeGuideDraft } from '../lib/sizeGuide'
import '../size-guide.css'

export function SizeGuideEditor({ id, draft, sizes, error, onChange }: {
  id: string
  draft: SizeGuideDraft | null
  sizes: string[]
  error?: string
  onChange: (draft: SizeGuideDraft | null) => void
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const nextKey = useRef(draft ? Math.max(...draft.columns.map(column => column.key)) + 1 : 1)
  const validation = draft && error ? readSizeGuideDraft(draft, sizes) : undefined
  const errorId = `${id}-error`
  function focusColumn(key: number) {
    requestAnimationFrame(() => sectionRef.current?.querySelector<HTMLInputElement>(`[data-guide-column="${key}"]`)?.focus({ preventScroll: true }))
  }
  function addColumn() {
    if (!draft || draft.columns.length >= MAX_SIZE_GUIDE_COLUMNS) return
    const key = nextKey.current++
    onChange({ ...draft, columns: [...draft.columns, { key, label: '' }] })
    focusColumn(key)
  }
  function removeColumn(key: number, index: number) {
    if (!draft || draft.columns.length === 1) return
    const columns = draft.columns.filter(column => column.key !== key)
    onChange({ ...draft, columns })
    focusColumn(columns[Math.min(index, columns.length - 1)].key)
  }

  return <section className="admin-form-section size-guide-editor" ref={sectionRef} aria-labelledby={`${id}-heading`}>
    <h3 id={`${id}-heading`}>Размерная сетка</h3>
    {!draft ? <button type="button" className="admin-button" data-guide-add onClick={() => { onChange(sizeGuideDraft()); focusColumn(0) }}><Plus size={16} aria-hidden="true" />Добавить размерную сетку</button> : <>
      <p className="admin-field-hint" id={`${id}-hint`}>До 6 замеров. Укажите единицы в названиях. Пустые строки не сохраняются.</p>
      <div className="size-guide-columns">
        {draft.columns.map((column, index) => <div className="size-guide-column" key={column.key}>
          <div className="admin-field">
            <label htmlFor={`${id}-column-${column.key}`}>Замер {index + 1}</label>
            <input id={`${id}-column-${column.key}`} data-guide-column={column.key} value={column.label} maxLength={MAX_SIZE_GUIDE_TEXT} placeholder="Длина стопы, см" autoComplete="off" required
              aria-invalid={!!validation?.invalidColumns?.includes(column.key)} aria-describedby={validation?.invalidColumns?.includes(column.key) ? errorId : `${id}-hint`}
              onChange={event => onChange({ ...draft, columns: draft.columns.map(item => item.key === column.key ? { ...item, label: event.target.value } : item) })} />
          </div>
          <button type="button" className="admin-icon-button" disabled={draft.columns.length === 1} aria-label={`Удалить замер ${index + 1}`} onClick={() => removeColumn(column.key, index)}><X size={17} aria-hidden="true" /></button>
        </div>)}
      </div>
      <button type="button" className="admin-text-button" disabled={draft.columns.length >= MAX_SIZE_GUIDE_COLUMNS} onClick={addColumn}><Plus size={15} aria-hidden="true" />Добавить замер</button>
      {sizes.length ? <div className="size-guide-scroll size-guide-editor-scroll" role="region" aria-label="Замеры по размерам" tabIndex={0}>
        <table className="size-guide-table size-guide-input-table">
          <caption className="admin-sr-only">Замеры по размерам товара</caption>
          <thead><tr><th scope="col">Размер</th>{draft.columns.map((column, index) => <th scope="col" key={column.key}>{column.label.trim() || `Замер ${index + 1}`}</th>)}</tr></thead>
          <tbody>{sizes.map(size => <tr key={size}><th scope="row" data-localize={false}>{size}</th>{draft.columns.map((column, index) => <td key={column.key}>
            <input value={draft.rows.get(size)?.get(column.key) ?? ''} maxLength={MAX_SIZE_GUIDE_TEXT} autoComplete="off"
              aria-label={`Замер ${column.label.trim() || index + 1} для размера ${size}`} aria-invalid={!!validation?.invalidValues} aria-describedby={validation?.invalidValues ? errorId : undefined}
              onChange={event => { const rows = new Map(draft.rows); const values = new Map(rows.get(size)); values.set(column.key, event.target.value); rows.set(size, values); onChange({ ...draft, rows }) }} />
          </td>)}</tr>)}</tbody>
        </table>
      </div> : <p className="admin-field-hint size-guide-no-sizes">Сначала укажите размеры товара.</p>}
      <div className="admin-field size-guide-note-field"><label htmlFor={`${id}-note`}>Примечание к замерам</label><textarea id={`${id}-note`} value={draft.note} maxLength={MAX_SIZE_GUIDE_NOTE} rows={3} onChange={event => onChange({ ...draft, note: event.target.value })} /></div>
      <button type="button" className="admin-button admin-button-danger" onClick={() => { onChange(null); requestAnimationFrame(() => sectionRef.current?.querySelector<HTMLButtonElement>('[data-guide-add]')?.focus({ preventScroll: true })) }}><Trash2 size={16} aria-hidden="true" />Удалить размерную сетку</button>
    </>}
    {error && <p className="admin-field-error size-guide-error" id={errorId}>{error}</p>}
  </section>
}
