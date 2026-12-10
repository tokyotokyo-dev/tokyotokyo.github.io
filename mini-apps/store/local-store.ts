import { defaultSettings } from '../../base/src/data/settings'
import type { StoreSettings } from '../../base/src/data/settings'
import type { Product } from '../../base/src/data/catalog'
import type { Administrator } from '../../base/src/lib/api'
import type { DistributorCode } from '../../base/src/data/discounts'
import { DEFAULT_PREVIEW_NAME } from '../shared/portfolio'

type State = { version: 1; products: Product[]; settings: StoreSettings; administrators: Administrator[]; codes: DistributorCode[]; requests: Record<string, string> }
const initialState = (): State => ({
  version: 1, products: [], codes: [], administrators: [], requests: {},
  settings: { ...structuredClone(defaultSettings), name: DEFAULT_PREVIEW_NAME, revision: '0', faqItems: [], welcomeMessage: '', heroTitle: '', heroDescription: '', heroButtonText: '' },
})

async function openStorage() {
  return await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('portfolio-store-demo', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('data')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Не удалось открыть хранилище браузера.'))
  })
}

async function photoData(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('Выберите JPEG, PNG или WebP до 8 МБ.')
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', .9)
  } finally { image.close() }
}

export function installLocalStore() {
  const originalFetch = window.fetch.bind(window)
  const storage = openStorage()
  const loaded = storage.then(db => new Promise<State>((resolve, reject) => {
    const transaction = db.transaction('data', 'readonly')
    const request = transaction.objectStore('data').get('state')
    request.onsuccess = () => {
      const saved = request.result as State | undefined
      resolve(saved?.version === 1 && Array.isArray(saved.products) && saved.settings ? saved : initialState())
    }
    request.onerror = () => reject(new Error('Не удалось прочитать данные магазина.'))
  }))
  let state: State
  const ready = loaded.then(value => { state = value })
  let mutations = Promise.resolve()
  const save = async (next: State) => {
    const db = await storage
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('data', 'readwrite')
      transaction.objectStore('data').put(next, 'state')
      transaction.oncomplete = () => resolve()
      transaction.onerror = transaction.onabort = () => reject(new Error('Не удалось сохранить изменения в браузере.'))
    })
    state = next
  }
  const respond = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
  const localRequest = async (url: URL, init: RequestInit) => {
    await ready
    const path = url.pathname, method = init.method ?? 'GET'
    const next = structuredClone(state)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {}
    if (path === '/api/catalog') return respond({ products: state.products })
    if (path === '/api/settings') return respond({ settings: state.settings, revision: state.settings.revision })
    if (path === '/api/admin/session') return respond({ isAdmin: true, user: { id: 1, firstName: 'Локальное демо' } })
    if (path === '/api/session') return respond({ user: { id: 1, firstName: 'Локальное демо' } })
    if (path === '/api/admin/settings' && method === 'PATCH') {
      const headers = new Headers(init.headers)
      if (headers.get('If-Match') !== `"${state.settings.revision ?? '0'}"`) return respond({ error: 'Настройки изменились. Обновите их перед сохранением.' }, 409)
      for (const rename of body.categoryRenames ?? []) next.products.forEach(product => { if (product.category === rename.from) product.category = rename.to })
      if (next.products.some(product => !body.categories.includes(product.category))) return respond({ error: 'Сначала перенесите товары из удаляемой категории.' }, 400)
      const { categoryRenames: _renames, ...fields } = body
      next.settings = { ...next.settings, ...fields, name: DEFAULT_PREVIEW_NAME, revision: crypto.randomUUID() }
      await save(next)
      return respond({ settings: next.settings, revision: next.settings.revision })
    }
    if (path.startsWith('/api/admin/products')) {
      const id = path.split('/')[4]
      if (method === 'DELETE') { next.products = next.products.filter(product => product.id !== id); await save(next); return respond({ ok: true }) }
      if (!(init.body instanceof FormData)) return respond({ error: 'Не удалось прочитать товар.' }, 400)
      const input = JSON.parse(String(init.body.get('product')))
      const previous = state.products.find(product => product.id === id)
      const requestId = new Headers(init.headers).get('Idempotency-Key')
      const known = requestId && state.requests[requestId]
      if (known) return respond({ product: state.products.find(product => product.id === known) })
      if (!input.name?.trim() || !Number.isFinite(input.price) || input.price < 0 || !input.sizes?.length || !input.colors?.length || !state.settings.categories.includes(input.category)) return respond({ error: 'Проверьте название, цену, категорию, размеры и цвета.' }, 400)
      const files = [...init.body.getAll('images'), ...init.body.getAll('image')].filter((file): file is File => file instanceof File)
      const uploaded = await Promise.all(files.map(photoData))
      const retained = input.images ?? previous?.images ?? []
      const images = input.imageOrder ? input.imageOrder.map((entry: string) => { const [kind, index] = entry.split(':'); return kind === 'existing' ? retained[Number(index)] : uploaded[Number(index)] }).filter(Boolean) : [...retained, ...uploaded]
      if (images.length > 10) return respond({ error: 'Можно добавить до 10 фотографий.' }, 400)
      const product: Product = { ...input, id: id ?? crypto.randomUUID(), image: images[0] ?? '', images }
      delete (product as Product & { imageOrder?: unknown }).imageOrder
      if (product.oldPrice === null) delete product.oldPrice
      if (product.tag === null) delete product.tag
      if (product.sizeGuide === null) delete product.sizeGuide
      next.products = previous ? next.products.map(item => item.id === id ? product : item) : [...next.products, product]
      if (requestId) next.requests[requestId] = product.id
      await save(next)
      return respond({ product })
    }
    if (path === '/api/admin/orders' || path === '/api/orders') return method === 'GET' ? respond({ orders: [] }) : respond({ error: 'Демо не отправляет заказы.' }, 400)
    if (path === '/api/admin/administrators') {
      if (method === 'GET') return respond({ administrators: state.administrators })
      if (!/^[1-9]\d{0,15}$/.test(body.telegramId) || !Number.isSafeInteger(Number(body.telegramId))) return respond({ error: 'Укажите числовой Telegram ID.' }, 400)
      const existing = state.administrators.find(admin => admin.telegramId === body.telegramId)
      if (existing) return respond({ administrator: existing, created: false })
      const administrator: Administrator = { telegramId: body.telegramId, source: 'panel', createdAt: new Date().toISOString() }
      next.administrators.push(administrator); await save(next)
      return respond({ administrator, created: true })
    }
    if (path.startsWith('/api/admin/distributor-codes')) {
      if (method === 'GET') return respond({ codes: state.codes })
      const id = path.split('/')[4], existing = state.codes.find(code => code.id === id)
      if (id && !existing) return respond({ error: 'Код не найден.' }, 404)
      const code = { ...existing, ...body, code: existing?.code ?? body.code?.toUpperCase(), id: id ?? crypto.randomUUID(), usedCount: existing?.usedCount ?? 0, createdAt: existing?.createdAt ?? new Date().toISOString() }
      if (!/^[A-Z0-9_-]{3,32}$/.test(code.code) || !Number.isInteger(code.percent) || code.percent < 1 || code.percent > 100 || !Number.isInteger(code.maxUses) || code.maxUses < Math.max(1, code.usedCount) || code.maxUses > 1000000) return respond({ error: 'Проверьте код, скидку и лимит.' }, 400)
      if (state.codes.some(item => item.code === code.code && item.id !== id)) return respond({ error: 'Такой код уже существует.' }, 409)
      next.codes = existing ? next.codes.map(item => item.id === id ? code : item) : [...next.codes, code]
      await save(next); return respond({ code })
    }
    if (path === '/api/loyalty/me') return respond({ loyalty: { enabled: state.settings.loyaltyProgram.enabled, spent: 0, level: null, nextLevel: state.settings.loyaltyProgram.levels[0] ?? null, remaining: state.settings.loyaltyProgram.levels[0]?.minimumSpend ?? 0 } })
    return respond({ error: 'Это действие недоступно в локальном демо.' }, 400)
  }
  window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href)
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return originalFetch(input, init)
    try {
      if (!init.method || init.method === 'GET') return await localRequest(url, init)
      const result = mutations.then(() => localRequest(url, init))
      mutations = result.then(() => {}, () => {})
      return await result
    } catch (error) { return respond({ error: error instanceof Error ? error.message : 'Не удалось сохранить изменения.' }, 500) }
  }
  // This identity belongs only to the browser demo transport; its API never reaches the server.
  window.Telegram = { WebApp: {
    initData: 'portfolio-local-preview', platform: 'unknown', version: '0',
    ready() {}, expand() {}, isVersionAtLeast: () => false,
    setHeaderColor() {}, setBackgroundColor() {}, onEvent() {}, offEvent() {},
    BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
  } }
}
