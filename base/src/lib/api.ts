import { MAX_PRODUCT_IMAGES } from '../data/catalog'
import type { Product } from '../data/catalog'
import { defaultSettings, productCountForms, supportContactsOf } from '../data/settings'
import type { CategoryRename, CountForms, FaqItem, LoyaltyProgram, StoreSettings, SupportContact } from '../data/settings'
import type { Order, OrderInput } from '../data/orders'
import { validOrderPhone, validTelegramUsername } from '../data/orders'
import type { CartItem } from '../data/catalog'
import type { AppliedDiscount, Discount, DistributorCode, DistributorCodeInput, OrderQuote } from '../data/discounts'
import { validDistributorCode } from '../data/discounts'
import { isSizeGuide } from './sizeGuide'

export type AdminUser = { id: number; firstName: string }
export type Administrator = { telegramId: string; source: 'server' | 'panel'; createdAt: string | null }
export type AdminProductInput = Omit<Product, 'id' | 'image'> & { id?: string; imageOrder?: (`existing:${number}` | `upload:${number}`)[] }

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function isLoyaltyProgram(value: unknown): value is LoyaltyProgram {
  if (!isRecord(value) || typeof value.enabled !== 'boolean' || !Array.isArray(value.levels) || value.levels.length > 10) return false
  const ids = new Set<string>(), names = new Set<string>()
  let previousSpend = -1
  for (const level of value.levels) {
    if (!isRecord(level) || typeof level.id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(level.id)
      || typeof level.name !== 'string' || !level.name.trim() || level.name.length > 40
      || typeof level.minimumSpend !== 'number' || !Number.isFinite(level.minimumSpend) || level.minimumSpend < 0 || level.minimumSpend > 1_000_000_000
      || Math.abs(level.minimumSpend * 100 - Math.round(level.minimumSpend * 100)) >= 0.000001
      || !Number.isInteger(level.discountPercent) || Number(level.discountPercent) < 0 || Number(level.discountPercent) > 100) return false
    const name = level.name.trim().toLocaleLowerCase('ru')
    const spend = Math.round(level.minimumSpend * 100)
    if (ids.has(level.id) || names.has(name) || spend <= previousSpend) return false
    ids.add(level.id); names.add(name); previousSpend = spend
  }
  return !value.enabled || value.levels.length > 0
}

function isFaqItems(value: unknown): value is FaqItem[] {
  if (!Array.isArray(value) || value.length > 20) return false
  const ids = new Set<string>(), questions = new Set<string>()
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(item.id)
      || typeof item.question !== 'string' || !item.question.trim() || item.question.length > 120
      || /[\u0000-\u001f\u007f-\u009f]/.test(item.question)
      || typeof item.answer !== 'string' || !item.answer.trim() || item.answer.length > 2000
      || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(item.answer)) return false
    const question = item.question.trim().toLocaleLowerCase('ru')
    if (ids.has(item.id) || questions.has(question)) return false
    ids.add(item.id); questions.add(question)
  }
  return true
}

function isSupportContact(value: unknown): value is SupportContact {
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value.id)
    || typeof value.value !== 'string') return false
  if (value.type === 'telegram') return validTelegramUsername(value.value)
  return value.type === 'phone' && validOrderPhone(value.value)
}

function isSupportContactArray(value: unknown): value is SupportContact[] {
  return Array.isArray(value) && value.length <= 20 && value.every(isSupportContact)
    && new Set(value.map(contact => contact.id)).size === value.length
}

function isProduct(value: unknown): value is Product {
  if (!isRecord(value)) return false
  return typeof value.id === 'string' && value.id.length > 0
    && typeof value.name === 'string'
    && typeof value.subtitle === 'string'
    && typeof value.category === 'string' && value.category.trim().length > 0
    && typeof value.image === 'string'
    && (value.images === undefined || (isStringArray(value.images) && value.images.length <= MAX_PRODUCT_IMAGES
      && value.images.every(image => image.trim().length > 0)))
    && typeof value.price === 'number' && Number.isFinite(value.price) && value.price >= 0
    && (value.oldPrice === undefined || (typeof value.oldPrice === 'number' && Number.isFinite(value.oldPrice)))
    && (value.tag === undefined || typeof value.tag === 'string')
    && isStringArray(value.sizes) && value.sizes.length > 0 && value.sizes.every(size => size.trim().length > 0)
    && (value.sizeGuide === undefined || isSizeGuide(value.sizeGuide, value.sizes))
    && (value.unavailableSizes === undefined || isStringArray(value.unavailableSizes))
    && Array.isArray(value.colors) && value.colors.length > 0 && value.colors.every(color => isRecord(color)
      && typeof color.name === 'string' && color.name.trim().length > 0
      && typeof color.hex === 'string' && /^#[0-9a-f]{6}$/i.test(color.hex))
    && typeof value.composition === 'string'
    && typeof value.description === 'string'
    && (value.isNew === undefined || typeof value.isNew === 'boolean')
}

function serverErrorMessage(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined
  const message = typeof body.error === 'string' ? body.error : body.message
  return typeof message === 'string' && message.trim() ? message.slice(0, 500) : undefined
}

export async function request(path: string, init: RequestInit = {}, protectedRequest = false, expectedAuth?: string): Promise<unknown> {
  const liveAuth = window.Telegram?.WebApp?.initData ?? ''
  if (expectedAuth !== undefined && liveAuth !== expectedAuth) {
    throw new ApiError('Аккаунт изменился. Повторите проверку доступа.', 401)
  }
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 25_000)
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (protectedRequest) {
    // The server verifies signed raw initData; admin routes additionally check the allowlist.
    const initData = expectedAuth ?? liveAuth
    if (initData) headers.set('Authorization', `tma ${initData}`)
  }

  try {
    const response = await fetch(path, {
      ...init,
      headers,
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
    const text = await response.text()
    let body: unknown
    if (text) {
      try { body = JSON.parse(text) as unknown } catch {
        if (response.ok) throw new ApiError('Сервер вернул некорректный ответ. Повторите запрос.', response.status)
      }
    }
    if (!response.ok) {
      const fallback = response.status === 401 || response.status === 403
        ? 'Доступ не подтверждён. Откройте магазин в Telegram с аккаунта администратора.'
        : response.status === 413
          ? 'Фотография слишком большая. Выберите файл до 8 МБ.'
          : `Не удалось выполнить запрос (${response.status}). Повторите попытку.`
      throw new ApiError(serverErrorMessage(body) ?? fallback, response.status)
    }
    return body
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(controller.signal.aborted
      ? 'Сервер не ответил вовремя. Проверьте соединение и повторите попытку.'
      : 'Не удалось связаться с сервером. Проверьте соединение и повторите попытку.')
  } finally {
    window.clearTimeout(timeout)
  }
}

function adminRequest(path: string, init?: RequestInit, expectedAuth?: string) {
  return request(path, init, true, expectedAuth)
}

export async function fetchCatalog(): Promise<Product[]> {
  const body = await request('/api/catalog')
  if (!isRecord(body) || !Array.isArray(body.products) || !body.products.every(isProduct)) {
    throw new ApiError('Не удалось прочитать каталог. Сервер вернул некорректные данные.')
  }
  return body.products
}

function readSettings(body: unknown): StoreSettings {
  if (!isRecord(body) || !isRecord(body.settings)) {
    throw new ApiError('Не удалось прочитать настройки магазина. Сервер вернул некорректные данные.')
  }
  const settings = body.settings
  if (typeof settings.name !== 'string' || !settings.name.trim()
    || typeof settings.tagline !== 'string' || typeof settings.heroTitle !== 'string'
    || typeof settings.heroDescription !== 'string' || typeof settings.heroButtonText !== 'string'
    || typeof settings.announcement !== 'string' || !isStringArray(settings.categories)
    || (settings.welcomeMessage !== undefined && typeof settings.welcomeMessage !== 'string')
    || settings.categories.length === 0 || settings.categories.some(category => !category.trim())
    || new Set(settings.categories.map(category => category.toLocaleLowerCase('ru'))).size !== settings.categories.length
    || (settings.catalogAllLabel !== undefined && (typeof settings.catalogAllLabel !== 'string' || !settings.catalogAllLabel.trim()))
    || (settings.categoryUnits !== undefined && (!isRecord(settings.categoryUnits) || Object.values(settings.categoryUnits).some(forms =>
      !isStringArray(forms) || forms.length !== 3 || forms.some(form => !form.trim()))))
    || (settings.loyaltyProgram !== undefined && !isLoyaltyProgram(settings.loyaltyProgram))
    || (settings.faqItems !== undefined && !isFaqItems(settings.faqItems))
    || (settings.returnPolicyText !== undefined && (typeof settings.returnPolicyText !== 'string' || settings.returnPolicyText.length > 2000
      || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(settings.returnPolicyText)))
    || (settings.supportContacts !== undefined && !isSupportContactArray(settings.supportContacts))
    || (settings.supportTelegram !== undefined && (typeof settings.supportTelegram !== 'string' || (settings.supportTelegram !== '' && !validTelegramUsername(settings.supportTelegram))))
    || (settings.supportPhone !== undefined && (typeof settings.supportPhone !== 'string' || (settings.supportPhone !== '' && !validOrderPhone(settings.supportPhone))))) {
    throw new ApiError('Не удалось прочитать настройки магазина. Сервер вернул некорректные данные.')
  }
  const supportContacts = supportContactsOf({
    supportContacts: isSupportContactArray(settings.supportContacts) ? settings.supportContacts : [],
    supportTelegram: typeof settings.supportTelegram === 'string' ? settings.supportTelegram : '',
    supportPhone: typeof settings.supportPhone === 'string' ? settings.supportPhone : '',
  })
  return {
    ...(typeof body.revision === 'string' && /^(?:0|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(body.revision) ? { revision: body.revision } : {}),
    name: settings.name,
    tagline: settings.tagline,
    heroTitle: settings.heroTitle,
    heroDescription: settings.heroDescription,
    heroButtonText: settings.heroButtonText,
    announcement: settings.announcement,
    categories: [...settings.categories],
    catalogAllLabel: typeof settings.catalogAllLabel === 'string' ? settings.catalogAllLabel : defaultSettings.catalogAllLabel,
    categoryUnits: Object.fromEntries(settings.categories.map(category => [category,
      isRecord(settings.categoryUnits) && Object.hasOwn(settings.categoryUnits, category)
        ? [...settings.categoryUnits[category] as CountForms]
        : [...(settings.categoryUnits === undefined && Object.hasOwn(defaultSettings.categoryUnits, category) ? defaultSettings.categoryUnits[category] : productCountForms)],
    ])),
    pickupAddress: typeof settings.pickupAddress === 'string' ? settings.pickupAddress : '',
    pickupHours: typeof settings.pickupHours === 'string' ? settings.pickupHours : '',
    welcomeMessage: typeof settings.welcomeMessage === 'string' ? settings.welcomeMessage : '',
    loyaltyProgram: isLoyaltyProgram(settings.loyaltyProgram) ? structuredClone(settings.loyaltyProgram) : structuredClone(defaultSettings.loyaltyProgram),
    faqItems: isFaqItems(settings.faqItems) ? structuredClone(settings.faqItems) : structuredClone(defaultSettings.faqItems),
    returnPolicyText: typeof settings.returnPolicyText === 'string' ? settings.returnPolicyText : defaultSettings.returnPolicyText,
    supportContacts: structuredClone(supportContacts),
    supportTelegram: typeof settings.supportTelegram === 'string' ? settings.supportTelegram : '',
    supportPhone: typeof settings.supportPhone === 'string' ? settings.supportPhone : '',
  }
}

export async function fetchSettings(): Promise<StoreSettings> {
  return readSettings(await request('/api/settings'))
}

export async function saveSettings(settings: StoreSettings, categoryRenames: CategoryRename[] = [], requestId: string = crypto.randomUUID(), expectedAuth?: string): Promise<StoreSettings> {
  const body = await adminRequest('/api/admin/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId, 'If-Match': `"${settings.revision ?? '0'}"` },
    body: JSON.stringify({
      categories: [...settings.categories],
      catalogAllLabel: settings.catalogAllLabel,
      categoryUnits: settings.categoryUnits,
      ...(categoryRenames.length ? { categoryRenames } : {}),
      pickupAddress: settings.pickupAddress,
      pickupHours: settings.pickupHours,
      welcomeMessage: settings.welcomeMessage,
      loyaltyProgram: settings.loyaltyProgram,
      faqItems: settings.faqItems,
      returnPolicyText: settings.returnPolicyText,
      supportContacts: settings.supportContacts,
      supportTelegram: settings.supportTelegram,
      supportPhone: settings.supportPhone,
    }),
  }, expectedAuth)
  return readSettings(body)
}

export async function checkAdmin(expectedAuth?: string): Promise<AdminUser | null> {
  // A plain browser cannot authenticate; avoid counting every visitor as a failed admin login.
  if (!window.Telegram?.WebApp?.initData) return null
  try {
    const body = await adminRequest('/api/admin/session', undefined, expectedAuth)
    if (!isRecord(body) || body.isAdmin !== true || !isRecord(body.user)
      || typeof body.user.id !== 'number' || !Number.isSafeInteger(body.user.id) || body.user.id <= 0
      || typeof body.user.firstName !== 'string') {
      throw new ApiError('Сервер не подтвердил права администратора. Повторите проверку доступа.')
    }
    return { id: body.user.id, firstName: body.user.firstName }
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null
    throw error
  }
}

function isAdministrator(value: unknown): value is Administrator {
  return isRecord(value) && typeof value.telegramId === 'string' && /^[1-9]\d{0,15}$/.test(value.telegramId)
    && Number.isSafeInteger(Number(value.telegramId))
    && ((value.source === 'server' && value.createdAt === null)
      || (value.source === 'panel' && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))))
}

export async function fetchAdministrators(expectedAuth: string): Promise<Administrator[]> {
  const body = await adminRequest('/api/admin/administrators', undefined, expectedAuth)
  if (!isRecord(body) || !Array.isArray(body.administrators) || !body.administrators.every(isAdministrator)
    || new Set(body.administrators.map(admin => admin.telegramId)).size !== body.administrators.length) {
    throw new ApiError('Не удалось прочитать список администраторов. Повторите загрузку.')
  }
  return body.administrators
}

export async function addAdministrator(telegramId: string, expectedAuth: string): Promise<{ administrator: Administrator; created: boolean }> {
  const body = await adminRequest('/api/admin/administrators', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telegramId }),
  }, expectedAuth)
  if (!isRecord(body) || !isAdministrator(body.administrator) || body.administrator.telegramId !== telegramId || typeof body.created !== 'boolean') {
    throw new ApiError('Результат добавления не подтверждён. Обновите список или повторите тот же Telegram ID.')
  }
  return { administrator: body.administrator, created: body.created }
}

export type AdminProductCreateRequest = Readonly<{
  requestId: string
  productJson: string
  files: readonly File[]
  fileField: 'image' | 'images'
}>

function adminProductJson(product: AdminProductInput) {
  // Omitted images preserve the gallery; an explicit array retains only those existing URLs.
  return JSON.stringify({
    ...(product.id ? { id: product.id } : {}),
    name: product.name,
    subtitle: product.subtitle,
    category: product.category,
    price: product.price,
    ...(product.oldPrice !== undefined ? { oldPrice: product.oldPrice } : product.id ? { oldPrice: null } : {}),
    ...(product.tag ? { tag: product.tag } : product.id ? { tag: null } : {}),
    sizes: product.sizes,
    ...(product.sizeGuide !== undefined ? { sizeGuide: product.sizeGuide } : product.id ? { sizeGuide: null } : {}),
    unavailableSizes: product.unavailableSizes ?? [],
    colors: product.colors.map(color => ({ name: color.name, hex: color.hex })),
    composition: product.composition,
    description: product.description,
    isNew: product.isNew ?? false,
    ...(product.images !== undefined ? { images: product.images } : {}),
    ...(product.imageOrder !== undefined ? { imageOrder: product.imageOrder } : {}),
  })
}

export function prepareAdminProductCreate(product: AdminProductInput, image?: File | File[]): AdminProductCreateRequest {
  if (product.id) throw new ApiError('Для изменения товара используется его существующий идентификатор.')
  return Object.freeze({
    requestId: crypto.randomUUID(),
    productJson: adminProductJson(product),
    files: Object.freeze(Array.isArray(image) ? [...image] : image ? [image] : []),
    fileField: Array.isArray(image) ? 'images' as const : 'image' as const,
  })
}

export async function saveAdminProduct(product: AdminProductInput, image?: File | File[], createRequest?: AdminProductCreateRequest, expectedAuth?: string): Promise<void> {
  const attempt = product.id ? undefined : createRequest ?? prepareAdminProductCreate(product, image)
  const body = new FormData()
  body.set('product', attempt?.productJson ?? adminProductJson(product))
  if (attempt) attempt.files.forEach(file => body.append(attempt.fileField, file))
  else if (Array.isArray(image)) image.forEach(file => body.append('images', file))
  else if (image) body.set('image', image)
  const result = await adminRequest(product.id ? `/api/admin/products/${encodeURIComponent(product.id)}` : '/api/admin/products', {
    method: product.id ? 'PATCH' : 'POST',
    ...(attempt ? { headers: { 'Idempotency-Key': attempt.requestId } } : {}),
    body,
  }, expectedAuth)
  if (attempt && (!isRecord(result) || !isProduct(result.product))) {
    throw new ApiError('Не удалось прочитать подтверждение сохранения товара. Повторите сохранение с теми же данными.')
  }
}

export async function deleteAdminProduct(id: string, expectedAuth?: string): Promise<void> {
  await adminRequest(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }, expectedAuth)
}

function isOrder(value: unknown): value is Order {
  if (!isRecord(value) || !isRecord(value.customer) || !isRecord(value.fulfillment)) return false
  const validLifecycle = (value.status === 'new' && value.paymentStatus === 'unpaid')
    || (value.status === 'completed' && value.paymentStatus === 'paid'
      && typeof value.completedAt === 'string' && Number.isFinite(Date.parse(value.completedAt)))
  return typeof value.id === 'string' && Number.isSafeInteger(value.number) && Number(value.number) > 0
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
    && validLifecycle && value.paymentMethod === 'after-fitting'
    && value.deliveryPrice === 0 && typeof value.total === 'number' && Number.isFinite(value.total) && value.total >= 0
    && (value.subtotal === undefined || isAmount(value.subtotal))
    && (value.discountAmount === undefined || isAmount(value.discountAmount))
    && (value.discount === undefined || value.discount === null || isDiscount(value.discount))
    && (value.appliedDiscount === undefined || value.appliedDiscount === null || isAppliedDiscount(value.appliedDiscount))
    && typeof value.customer.name === 'string'
    && ((typeof value.customer.phone === 'string' && value.customer.telegramUsername === undefined)
      || (value.customer.phone === undefined && typeof value.customer.telegramUsername === 'string'
        && /^@[a-z][a-z0-9_]{0,31}$/.test(value.customer.telegramUsername)))
    && ['delivery', 'pickup'].includes(String(value.fulfillment.method)) && typeof value.fulfillment.address === 'string'
    && typeof value.comment === 'string' && Array.isArray(value.items) && value.items.length > 0
    && value.items.every(item => isRecord(item) && typeof item.productId === 'string' && typeof item.name === 'string'
      && typeof item.image === 'string' && typeof item.size === 'string' && typeof item.color === 'string'
      && Number.isInteger(item.quantity) && Number(item.quantity) > 0
      && typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice)
      && typeof item.lineTotal === 'number' && Number.isFinite(item.lineTotal))
}

export async function placeOrder(input: OrderInput): Promise<Order> {
  const body = await request('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }, true)
  if (!isRecord(body) || !isOrder(body.order)) throw new ApiError('Не удалось прочитать подтверждение заказа. Повторите запрос с теми же данными.')
  return body.order
}

export type OrderPage = { orders: Order[]; nextCursor?: number }

function isOrderPage(value: unknown): value is OrderPage {
  return isRecord(value) && Array.isArray(value.orders) && value.orders.length <= 50 && value.orders.every(isOrder)
    && (value.nextCursor === undefined || (Number.isSafeInteger(value.nextCursor) && Number(value.nextCursor) > 0
      && value.orders.length > 0 && value.nextCursor === value.orders.at(-1)?.number))
}

export async function fetchOrderPage(admin = false, cursor?: number, expectedAuth?: string): Promise<OrderPage> {
  if (cursor !== undefined && (!Number.isSafeInteger(cursor) || cursor <= 0)) throw new ApiError('Не удалось прочитать заказы. Обновите список.')
  const path = admin ? '/api/admin/orders' : '/api/orders'
  const body = await request(`${path}${cursor === undefined ? '' : `?cursor=${cursor}`}`, {}, true, expectedAuth)
  if (!isOrderPage(body) || (cursor !== undefined && body.nextCursor !== undefined && body.nextCursor >= cursor)) {
    throw new ApiError('Не удалось прочитать заказы. Повторите загрузку.')
  }
  return body
}

export async function updateOrderStatus(number: number, status: 'new' | 'completed', expectedAuth: string): Promise<Order> {
  if (!Number.isSafeInteger(number) || number < 1) throw new ApiError('Некорректный номер заказа.')
  const body = await adminRequest(`/api/admin/orders/${number}/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  }, expectedAuth)
  if (!isRecord(body) || !isOrder(body.order) || body.order.number !== number || body.order.status !== status) {
    throw new ApiError('Не удалось подтвердить новый статус заказа. Обновите список и проверьте заказ.')
  }
  return body.order
}

// Compatibility for callers which only display the first page.
export async function fetchOrders(admin = false): Promise<Order[]> {
  return (await fetchOrderPage(admin)).orders
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000_000_000
}

function isDiscount(value: unknown): value is Discount {
  return isRecord(value) && typeof value.code === 'string' && validDistributorCode(value.code)
    && Number.isInteger(value.percent) && Number(value.percent) >= 1 && Number(value.percent) <= 100
}

function isAppliedDiscount(value: unknown): value is AppliedDiscount {
  if (!isRecord(value) || !Number.isInteger(value.percent) || Number(value.percent) < 0 || Number(value.percent) > 100) return false
  return value.source === 'loyalty'
    ? typeof value.levelName === 'string' && !!value.levelName.trim() && value.levelName.length <= 40
    : value.source === 'distributor' && isDiscount({ code: value.code, percent: value.percent })
}

export type LoyaltySummary = {
  enabled: boolean
  spent: number
  level: { name: string; minimumSpend: number; discountPercent: number } | null
  nextLevel: { name: string; minimumSpend: number; discountPercent: number } | null
  remaining: number
}

export async function fetchLoyaltySummary(expectedAuth?: string): Promise<LoyaltySummary> {
  const body = await request('/api/loyalty/me', {}, true, expectedAuth)
  const summary = isRecord(body) && isRecord(body.loyalty) ? body.loyalty : null
  const isLevel = (value: unknown) => value === null || (isRecord(value) && typeof value.name === 'string' && !!value.name.trim()
    && isAmount(value.minimumSpend) && Number.isInteger(value.discountPercent) && Number(value.discountPercent) >= 0 && Number(value.discountPercent) <= 100)
  if (!summary || typeof summary.enabled !== 'boolean' || !isAmount(summary.spent) || !isLevel(summary.level) || !isLevel(summary.nextLevel)
    || !isAmount(summary.remaining) || (!summary.enabled && (summary.level !== null || summary.nextLevel !== null))) {
    throw new ApiError('Не удалось прочитать уровень покупателя. Повторите загрузку.')
  }
  return summary as LoyaltySummary
}

function isDistributorCode(value: unknown): value is DistributorCode {
  if (!isRecord(value)) return false
  return typeof value.id === 'string' && value.id.length > 0
    && typeof value.distributor === 'string' && typeof value.active === 'boolean'
    && Number.isInteger(value.maxUses) && Number(value.maxUses) >= 1 && Number(value.maxUses) <= 1_000_000
    && Number.isInteger(value.usedCount) && Number(value.usedCount) >= 0 && Number(value.usedCount) <= Number(value.maxUses)
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
    && isDiscount(value)
}

export async function fetchDistributorCodes(): Promise<DistributorCode[]> {
  const body = await adminRequest('/api/admin/distributor-codes')
  if (!isRecord(body) || !Array.isArray(body.codes) || !body.codes.every(isDistributorCode)) throw new ApiError('Не удалось прочитать коды. Повторите загрузку.')
  return body.codes
}

export async function saveDistributorCode(input: DistributorCodeInput, id?: string): Promise<DistributorCode> {
  const { code, distributor, percent, maxUses, active } = input
  const body = await adminRequest(`/api/admin/distributor-codes${id ? `/${encodeURIComponent(id)}` : ''}`, {
    method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(!id ? { code } : {}), distributor, percent, maxUses, active }),
  })
  if (!isRecord(body) || !isDistributorCode(body.code)) throw new ApiError('Не удалось прочитать сохранённый код. Обновите список перед повтором.')
  return body.code
}

export async function validateDistributorCode(code: string, expectedAuth?: string): Promise<Discount> {
  const body = await request('/api/distributor-codes/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }, true, expectedAuth)
  if (!isRecord(body) || !isDiscount(body.discount) || body.discount.code !== code) throw new ApiError('Не удалось проверить код. Повторите попытку.')
  return body.discount
}

export async function quoteOrder(items: CartItem[], distributorCode?: string): Promise<OrderQuote> {
  const body = await request('/api/orders/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, ...(distributorCode ? { distributorCode } : {}) }) }, true)
  if (!isRecord(body) || !isRecord(body.quote)) throw new ApiError('Не удалось рассчитать скидку. Повторите попытку.')
  const quote = body.quote
  const applied = isAppliedDiscount(quote.appliedDiscount) ? quote.appliedDiscount : null
  const validApplied = quote.appliedDiscount === undefined || quote.appliedDiscount === null || applied !== null
  const discount = quote.discount === null ? null : isDiscount(quote.discount) ? quote.discount : undefined
  const validAmounts = isAmount(quote.subtotal) && isAmount(quote.discountAmount) && isAmount(quote.total)
  if (!validAmounts || !validApplied || (quote.discount !== null && discount === undefined)) {
    throw new ApiError('Сервер вернул некорректный расчёт скидки. Повторите попытку.')
  }
  const subtotal = quote.subtotal as number
  const discountAmount = quote.discountAmount as number
  const total = quote.total as number
  const usedPercent = applied?.percent ?? discount?.percent ?? 0
  const expectedDiscount = Number((BigInt(Math.round(subtotal * 100)) * BigInt(usedPercent) + 50n) / 100n)
  const discountShapeValid = applied
    ? (applied.source === 'loyalty' ? discount === null && (!distributorCode || applied.percent >= 1)
      : distributorCode === applied.code && discount?.code === applied.code && discount.percent === applied.percent)
    : (distributorCode ? discount?.code === distributorCode : discount === null)
  if (!discountShapeValid
    || Math.round(subtotal * 100) - Math.round(discountAmount * 100) !== Math.round(total * 100)
    || expectedDiscount !== Math.round(discountAmount * 100)) {
    throw new ApiError('Сервер вернул некорректный расчёт скидки. Повторите попытку.')
  }
  return quote as OrderQuote
}

export async function fetchBuyerSession(): Promise<{ id: number; firstName: string }> {
  const body = await request('/api/session', {}, true)
  if (!isRecord(body) || !isRecord(body.user) || !Number.isSafeInteger(body.user.id) || Number(body.user.id) <= 0 || typeof body.user.firstName !== 'string') {
    throw new ApiError('Не удалось подтвердить аккаунт покупателя. Повторите проверку.')
  }
  return { id: Number(body.user.id), firstName: body.user.firstName }
}
