import type { CartItem } from '../data/catalog'
import { validDistributorCode } from '../data/discounts'

export function readDistributorCode(): string {
  try {
    const code: unknown = JSON.parse(localStorage.getItem('forma:distributor-code') ?? '""')
    return typeof code === 'string' && validDistributorCode(code) ? code : ''
  } catch { return '' }
}

export const MAX_FAVORITES = 1000
export const favoritesKey = (demo = false) => demo ? 'forma:demo-favorites' : 'forma:favorites'
export type FavoritesSnapshot = { ok: true; ids: string[]; raw: string | null }
type FavoritesResult = FavoritesSnapshot | { ok: false; error: string; current?: FavoritesSnapshot }
const favoritesReadError = 'Не удалось прочитать избранное. Повторите загрузку. Данные на устройстве не изменены.'

export function readFavorites(demo = false): FavoritesResult {
  try {
    const raw = localStorage.getItem(favoritesKey(demo))
    const value: unknown = JSON.parse(raw ?? '[]')
    // A failed or partial read must never become a writable empty list.
    if (!Array.isArray(value) || value.length > MAX_FAVORITES
      || !value.every((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128)) {
      return { ok: false, error: favoritesReadError }
    }
    return { ok: true, ids: [...new Set(value)], raw }
  } catch { return { ok: false, error: favoritesReadError } }
}

export function saveFavorites(snapshot: FavoritesSnapshot, ids: string[], demo = false): FavoritesResult {
  const current = readFavorites(demo)
  if (!current.ok) return current
  if (current.raw !== snapshot.raw) return { ok: false, current, error: 'Избранное изменилось в другой вкладке. Повторите действие.' }
  if (ids.length > MAX_FAVORITES) return { ok: false, current, error: 'В избранном уже 1000 товаров. Уберите один, чтобы добавить другой.' }
  if (ids.length === current.ids.length && ids.every((id, index) => id === current.ids[index])) return current
  try {
    const raw = JSON.stringify(ids)
    localStorage.setItem(favoritesKey(demo), raw)
    const saved = readFavorites(demo)
    if (saved.ok && saved.raw === raw) return saved
    return { ok: false, ...(saved.ok ? { current: saved } : {}), error: 'Не удалось подтвердить сохранение избранного. Повторите действие.' }
  } catch { return { ok: false, current, error: 'Не удалось сохранить избранное. Повторите действие.' } }
}

export function readCart(demo = false): CartItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(demo ? 'forma:demo-cart' : 'forma:cart') ?? '[]')
    return cleanCart(value)
  } catch { return [] }
}

export function cleanCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.flatMap((item): CartItem[] => {
    if (!item || typeof item !== 'object') return []
    if (typeof item.productId !== 'string' || !item.productId || item.productId.length > 128 || typeof item.size !== 'string' || item.size.length > 30 || typeof item.color !== 'string' || item.color.length > 80 || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10) return []
    const key = JSON.stringify([item.productId, item.size, item.color])
    if (seen.has(key)) return []
    seen.add(key)
    return [{ productId: item.productId, size: item.size, color: item.color, quantity: item.quantity }]
  }).slice(0, 100)
}

export function persist(key: string, value: unknown): boolean {
  try { localStorage.setItem(`forma:${key}`, JSON.stringify(value)); return true } catch { return false }
}
