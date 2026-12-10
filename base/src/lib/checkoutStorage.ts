import type { OrderInput, RejectedCheckout } from '../data/orders'
import { validTelegramUsername } from '../data/orders'
import { validDistributorCode } from '../data/discounts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, max: number, min = 0): value is string => typeof value === 'string' && value.length >= min && value.length <= max
const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key))

// Storage is untrusted. Keep only a bounded, valid request, never Telegram credentials.
function isInput(value: unknown): value is OrderInput {
  if (!record(value) || !keys(value, ['requestId', 'items', 'expectedTotal', 'distributorCode', 'customer', 'fulfillment', 'comment'])
    || typeof value.requestId !== 'string' || !uuid.test(value.requestId)
    || typeof value.expectedTotal !== 'number' || !Number.isFinite(value.expectedTotal) || value.expectedTotal < 0 || value.expectedTotal > 1e12
    || !text(value.comment, 1000) || (value.distributorCode !== undefined && (typeof value.distributorCode !== 'string' || !validDistributorCode(value.distributorCode)))
    || !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100
    || !record(value.customer) || !text(value.customer.name, 120, 1)
    || !keys(value.customer, ['name', 'phone', 'telegramUsername']) || !record(value.fulfillment)) return false
  const customer = value.customer
  if (!(text(customer.phone, 40, 7) && customer.telegramUsername === undefined)
    && !(customer.phone === undefined && text(customer.telegramUsername, 33, 2) && validTelegramUsername(customer.telegramUsername))) return false
  if (!(value.fulfillment.method === 'pickup' && keys(value.fulfillment, ['method']))
    && !(value.fulfillment.method === 'delivery' && keys(value.fulfillment, ['method', 'address']) && text(value.fulfillment.address, 300, 1))) return false
  const seen = new Set<string>()
  return value.items.every(item => {
    if (!record(item) || !keys(item, ['productId', 'size', 'color', 'quantity']) || !text(item.productId, 128, 1)
      || !text(item.size, 30, 1) || !text(item.color, 60, 1) || !Number.isInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 10) return false
    const key = JSON.stringify([item.productId, item.size, item.color])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function storageKey(buyerId: number) {
  if (!Number.isSafeInteger(buyerId) || buyerId <= 0) throw new Error('Не удалось подтвердить аккаунт покупателя.')
  return `forma:checkout:${buyerId}`
}

function readEnvelope(buyerId: number): { input: OrderInput; rejection?: RejectedCheckout } | null {
  const raw = sessionStorage.getItem(storageKey(buyerId))
  if (raw === null) return null
  if (raw.length > 131072) throw new Error('Не удалось прочитать предыдущую попытку. Проверьте заказы в профиле.')
  let value: unknown
  try { value = JSON.parse(raw) as unknown } catch { throw new Error('Не удалось прочитать предыдущую попытку. Проверьте заказы в профиле.') }
  if (!record(value) || !keys(value, ['version', 'buyerId', 'input', 'rejection']) || value.version !== 1 || value.buyerId !== buyerId || !isInput(value.input)
    || (value.rejection !== undefined && (!record(value.rejection) || !keys(value.rejection, ['message', 'priceMismatch'])
      || !text(value.rejection.message, 500, 1) || typeof value.rejection.priceMismatch !== 'boolean'))) {
    throw new Error('Не удалось прочитать предыдущую попытку. Проверьте заказы в профиле.')
  }
  return { input: value.input, ...(value.rejection !== undefined ? { rejection: value.rejection as RejectedCheckout } : {}) }
}

export function readPendingCheckout(buyerId: number): OrderInput | null {
  return readEnvelope(buyerId)?.input ?? null
}

export function readRejectedCheckout(buyerId: number): RejectedCheckout | null {
  return readEnvelope(buyerId)?.rejection ?? null
}

function writeEnvelope(buyerId: number, input: OrderInput, rejection?: RejectedCheckout) {
  const key = storageKey(buyerId)
  const value = JSON.stringify({ version: 1, buyerId, input, ...(rejection ? { rejection } : {}) })
  if (value.length > 131072) throw new Error('Не удалось сохранить попытку оформления. Сократите комментарий или состав заказа.')
  sessionStorage.setItem(key, value)
  if (sessionStorage.getItem(key) !== value) throw new Error('Не удалось сохранить попытку оформления на устройстве. Повторите попытку.')
}

export function savePendingCheckout(buyerId: number, input: OrderInput) {
  if (!isInput(input)) throw new Error('Не удалось сохранить попытку оформления. Проверьте данные заказа.')
  const previous = readEnvelope(buyerId)
  if (previous && JSON.stringify(previous.input) !== JSON.stringify(input)) {
    throw new Error('Предыдущая попытка ещё не подтверждена. Сначала проверьте предыдущий заказ.')
  }
  writeEnvelope(buyerId, input, previous?.rejection)
}

export function markPendingCheckoutRejected(buyerId: number, input: OrderInput, rejection: RejectedCheckout) {
  // Persist the definite result before cart generations may be removed. Reload resumes cleanup, never a new POST.
  savePendingCheckout(buyerId, input)
  writeEnvelope(buyerId, input, { message: rejection.message.slice(0, 500), priceMismatch: rejection.priceMismatch })
}

export function clearPendingCheckout(buyerId: number, requestId: string): boolean {
  const current = readPendingCheckout(buyerId)
  if (!current) return true
  if (current.requestId !== requestId) return false
  const key = storageKey(buyerId)
  sessionStorage.removeItem(key)
  return sessionStorage.getItem(key) === null
}
