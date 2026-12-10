import type { ProductSizeGuide } from '../data/catalog'

export const MAX_SIZE_GUIDE_COLUMNS = 6
export const MAX_SIZE_GUIDE_ROWS = 40
export const MAX_SIZE_GUIDE_TEXT = 60
export const MAX_SIZE_GUIDE_NOTE = 1000

export type SizeGuideDraft = {
  columns: { key: number; label: string }[]
  rows: Map<string, Map<number, string>>
  note: string
}

export function sizeGuideDraft(guide?: ProductSizeGuide): SizeGuideDraft {
  return {
    columns: guide ? guide.columns.map((label, key) => ({ key, label })) : [{ key: 0, label: '' }],
    rows: new Map(guide?.rows.map(row => [row.size, new Map(row.values.map((value, key) => [key, value]))])),
    note: guide?.note ?? '',
  }
}

export function readSizeGuideDraft(draft: SizeGuideDraft, sizes: string[]): { value?: ProductSizeGuide; error?: string; invalidColumns?: number[]; invalidValues?: boolean } {
  const columns = draft.columns.map(column => column.label.trim())
  const invalidColumns = draft.columns.filter((_, index) => !columns[index] || columns[index].length > MAX_SIZE_GUIDE_TEXT
    || columns.some((label, other) => other !== index && label.toLocaleLowerCase('ru') === columns[index].toLocaleLowerCase('ru'))).map(column => column.key)
  if (!columns.length || columns.length > MAX_SIZE_GUIDE_COLUMNS || invalidColumns.length) {
    return { error: 'Укажите от 1 до 6 разных названий замеров, до 60 символов каждое.', invalidColumns }
  }
  const rows = sizes.map(size => ({ size, values: draft.columns.map(column => (draft.rows.get(size)?.get(column.key) ?? '').trim()) }))
    .filter(row => row.values.some(Boolean))
  if (rows.length === 0) return { error: 'Заполните хотя бы один замер для текущих размеров товара.', invalidValues: true }
  if (rows.length > MAX_SIZE_GUIDE_ROWS || rows.some(row => row.values.some(value => value.length > MAX_SIZE_GUIDE_TEXT))) {
    return { error: 'Укажите до 40 строк и до 60 символов в каждом замере.', invalidValues: true }
  }
  const note = draft.note.trim()
  if (note.length > MAX_SIZE_GUIDE_NOTE) return { error: 'Сократите примечание до 1000 символов.' }
  return { value: { columns, rows, ...(note ? { note } : {}) } }
}

export function isSizeGuide(value: unknown, sizes: string[]): value is ProductSizeGuide {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const guide = value as Record<string, unknown>
  if (!Array.isArray(guide.columns) || guide.columns.length < 1 || guide.columns.length > MAX_SIZE_GUIDE_COLUMNS
    || !guide.columns.every(label => typeof label === 'string' && label === label.trim() && label.length >= 1 && label.length <= MAX_SIZE_GUIDE_TEXT)) return false
  const columns = guide.columns as string[]
  if (new Set(columns.map(label => label.toLocaleLowerCase('ru'))).size !== columns.length) return false
  if (guide.note !== undefined && (typeof guide.note !== 'string' || guide.note !== guide.note.trim() || guide.note.length > MAX_SIZE_GUIDE_NOTE)) return false
  if (!Array.isArray(guide.rows) || guide.rows.length < 1 || guide.rows.length > MAX_SIZE_GUIDE_ROWS) return false
  const seen = new Set<string>()
  let filled = false
  for (const item of guide.rows) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return false
    const row = item as Record<string, unknown>
    if (typeof row.size !== 'string' || !sizes.includes(row.size) || seen.has(row.size)
      || !Array.isArray(row.values) || row.values.length !== columns.length
      || !row.values.every(cell => typeof cell === 'string' && cell === cell.trim() && cell.length <= MAX_SIZE_GUIDE_TEXT)) return false
    seen.add(row.size)
    filled ||= row.values.some(cell => cell.length > 0)
  }
  return filled
}
