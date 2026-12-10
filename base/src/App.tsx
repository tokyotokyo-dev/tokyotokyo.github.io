import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Grid2X2, Heart, MapPin, MessageCircle, Minus, Plus, Search, ShoppingBag, SlidersHorizontal, Truck, UserRound, X } from 'lucide-react'
import { products as demoProducts, formatPrice, cartKey } from './data/catalog'
import type { CartItem, Category, Product } from './data/catalog'
import { favoritesKey, readFavorites, saveFavorites, readDistributorCode, persist } from './lib/storage'
import { CartStorage } from './lib/cartStorage'
import type { CartSnapshot } from './lib/cartStorage'
import { haptic, initTelegram, telegram } from './lib/telegram'
import { ProductCard } from './components/ProductCard'
import { ProductDetail } from './components/ProductDetail'
import { Sheet } from './components/Sheet'
import { Filters, initialFilters, countFilters, matchesFilters } from './components/Filters'
import type { FiltersValue } from './components/Filters'
import { ProductMedia } from './components/ProductMedia'
import { StoreChat } from './components/StoreChat'
import { StoreProfile } from './components/StoreProfile'
import { AdminPanel } from './components/AdminPanel'
import { checkAdmin, fetchCatalog, fetchSettings, quoteOrder } from './lib/api'
import { defaultSettings, supportContactsOf } from './data/settings'
import { SortControl } from './components/SortControl'
import type { SortValue } from './components/SortControl'
import { Checkout, PurchaseTerms } from './components/Checkout'
import { PendingCheckoutNotice } from './components/PendingCheckoutNotice'
import { StoreSupportContacts } from './components/StoreSupportContacts'
import type { CheckoutAttempts, Order } from './data/orders'
import { effectiveDiscount, normalizeDistributorCode } from './data/discounts'
import type { OrderQuote } from './data/discounts'
import { toMinorUnits } from './lib/money'
import { categoryCountForms, commonCountForms, formatCount } from './lib/counts'

type View = 'catalog' | 'favorites' | 'cart' | 'chat' | 'profile'
type Modal = { type: 'product'; id: string } | { type: 'filters' | 'delivery' | 'support' | 'checkout' | 'about' } | null
type FavoriteRetry = { type: 'selection'; id: string; selected: boolean } | { type: 'sync' | 'cleanup' }
const tabs = [
  { id: 'catalog', label: 'Каталог', Icon: Grid2X2 },
  { id: 'cart', label: 'Корзина', Icon: ShoppingBag },
  { id: 'chat', label: 'Связь и частые вопросы', Icon: MessageCircle },
  { id: 'profile', label: 'Профиль', Icon: UserRound },
] as const

function getView(): View { const hash = window.location.hash.slice(1); return ['catalog', 'favorites', 'cart', 'chat', 'profile'].includes(hash) ? hash as View : 'catalog' }

function animateProductToCart(origin: HTMLElement | null) {
  if (!origin || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const destination = document.querySelector<HTMLElement>('[data-cart-target] .dock-icon')
  if (!destination) return
  const from = origin.getBoundingClientRect()
  const to = destination.getBoundingClientRect()
  if (!from.width || !from.height || !to.width || !to.height) return

  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const scale = Math.min(to.width / from.width, to.height / from.height)
  const followsCurve = window.CSS.supports('offset-path', 'path("M 0 0 L 1 1")')
    && window.CSS.supports('offset-distance', '100%')

  const flight = document.createElement('div')
  flight.className = 'cart-flight'
  flight.setAttribute('aria-hidden', 'true')
  flight.dataset.cartFlight = 'true'
  flight.dataset.originLeft = String(from.left)
  flight.dataset.originTop = String(from.top)
  Object.assign(flight.style, {
    left: `${followsCurve ? from.left + from.width / 2 : from.left}px`,
    top: `${followsCurve ? from.top + from.height / 2 : from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  })

  if (followsCurve) {
    const arc = Math.min(84, Math.max(36, Math.hypot(dx, dy) * .08))
    flight.style.offsetPath = `path("M 0 0 C ${dx * .2} ${dy * .2 - arc} ${dx * .8} ${dy * .8 - arc} ${dx} ${dy}")`
    flight.style.offsetAnchor = '50% 50%'
    flight.style.offsetRotate = '0deg'
  }

  const image = origin.querySelector('img')
  if (image) {
    const copy = image.cloneNode(false) as HTMLImageElement
    copy.removeAttribute('alt')
    copy.className = 'cart-flight-image'
    copy.setAttribute('aria-hidden', 'true')
    flight.append(copy)
  } else {
    const placeholder = origin.querySelector('.product-placeholder')?.cloneNode(true) as HTMLElement | undefined
    if (placeholder) {
      placeholder.querySelectorAll('span').forEach(span => span.remove())
      placeholder.querySelector('svg')?.setAttribute('aria-hidden', 'true')
      flight.append(placeholder)
    }
  }

  document.body.append(flight)
  const keyframes: Keyframe[] = followsCurve
    ? [
      { offsetDistance: '0%', transform: 'scale(1)', opacity: 1 },
      { offsetDistance: '100%', transform: `scale(${scale})`, opacity: .32 },
    ]
    : [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: .32 },
    ]
  const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'ease-out'
  const animation = flight.animate(keyframes, { duration: 480, easing: followsCurve ? 'cubic-bezier(.77, 0, .175, 1)' : easing, fill: 'both' })
  animation.onfinish = () => flight.remove()
  animation.oncancel = () => flight.remove()
}

const isDemo = new URLSearchParams(window.location.search).get('demo') === '1'

function isCartItemAvailable(item: CartItem, products: Product[]) {
  const product = products.find(candidate => candidate.id === item.productId)
  return !!product && product.sizes.includes(item.size)
    && !product.unavailableSizes?.includes(item.size)
    && product.colors.some(color => color.name === item.color)
}

type AppProps = {
  storeName?: string
  showBrandArtwork?: boolean
  demoSettings?: typeof defaultSettings
  initialAdminOpen?: boolean
}

export default function App({ storeName, showBrandArtwork = true, demoSettings, initialAdminOpen = false }: AppProps = {}) {
  const [view, setView] = useState<View>(getView)
  const [modal, setModal] = useState<Modal>(null)
  const [initialFavorites] = useState(() => readFavorites(isDemo))
  const [favorites, setFavorites] = useState(() => initialFavorites.ok ? initialFavorites.ids : [])
  const [favoritesError, setFavoritesError] = useState(() => initialFavorites.ok ? '' : initialFavorites.error)
  const [favoriteRetry, setFavoriteRetry] = useState<FavoriteRetry | null>(() => initialFavorites.ok ? null : { type: 'sync' })
  const [cartStorage] = useState(() => new CartStorage(isDemo))
  const [cartState, setCartState] = useState(() => cartStorage.read())
  const storedCart = cartState.items
  const checkoutCartSnapshot = useRef<CartSnapshot | null>(null)
  const [distributorCode, setDistributorCode] = useState(() => isDemo ? '' : readDistributorCode())
  const [appliedCartQuote, setAppliedCartQuote] = useState<{ cartKey: string; auth: string; loyaltyKey: string; quote: OrderQuote } | null>(null)
  const [cartCodeBusy, setCartCodeBusy] = useState(false)
  const [cartCodeError, setCartCodeError] = useState('')
  const cartQuoteAttempt = useRef(0)
  const cartQuoteIdentityRef = useRef('')
  const checkoutAttempts = useRef<CheckoutAttempts>({ ids: new Map(), lastInput: null, lastQuote: null })
  const [products, setProducts] = useState<Product[]>(isDemo ? demoProducts : [])
  const [settings, setSettings] = useState(isDemo && demoSettings ? demoSettings : defaultSettings)
  const displayName = storeName ?? settings.name
  const [catalogLoading, setCatalogLoading] = useState(!isDemo)
  const [catalogError, setCatalogError] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [favoritesNotice, setFavoritesNotice] = useState(false)
  const catalogLoadId = useRef(0)
  const settingsLoadId = useRef(0)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminAccess, setAdminAccess] = useState<'checking' | 'ready' | 'denied' | 'error'>('checking')
  const adminLoadId = useRef(0)
  const [adminOpen, setAdminOpen] = useState(initialAdminOpen)
  const [category, setCategory] = useState<Category | null>(null)
  const [query, setQuery] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [sort, setSort] = useState<SortValue>('default')
  const [filters, setFilters] = useState<FiltersValue>(initialFilters)
  const [toast, setToast] = useState('')
  const categories = [{ value: null, label: settings.catalogAllLabel }, ...settings.categories.map(value => ({ value, label: value }))]
  const supportContacts = supportContactsOf(settings)

  const catalogResolved = isDemo || (!catalogLoading && !catalogError)
  const cart = useMemo(() => storedCart.filter(item => isCartItemAvailable(item, products)), [storedCart, products])
  const unavailableCart = useMemo(() => catalogResolved
    ? storedCart.filter(item => !isCartItemAvailable(item, products))
    : [], [catalogResolved, storedCart, products])

  const reloadSettings = useCallback(async () => {
    if (isDemo && demoSettings) {
      setSettings(demoSettings)
      setSettingsError('')
      setSettingsLoading(false)
      return
    }
    const requestId = ++settingsLoadId.current
    setSettingsLoading(true)
    try {
      const savedSettings = await fetchSettings()
      if (requestId !== settingsLoadId.current) return
      setSettings(savedSettings)
      setCategory(current => current === null || savedSettings.categories.includes(current) ? current : null)
      setSettingsError('')
    } catch {
      if (requestId === settingsLoadId.current) setSettingsError('Не удалось загрузить настройки магазина. Некоторые сведения могут быть неполными.')
    } finally {
      if (requestId === settingsLoadId.current) setSettingsLoading(false)
    }
  }, [demoSettings])

  const reloadCatalog = useCallback(async (reportFailure = false) => {
    const requestId = ++catalogLoadId.current
    setCatalogLoading(true)
    setCatalogError('')
    const catalogRequest = fetchCatalog()
      .then(items => { if (requestId === catalogLoadId.current) { setProducts(items); setAppliedCartQuote(null) } })
      .catch(cause => {
        if (requestId === catalogLoadId.current) setCatalogError('Не удалось загрузить каталог. Повторите попытку.')
        if (reportFailure) throw cause
      })
      .finally(() => { if (requestId === catalogLoadId.current) setCatalogLoading(false) })
    await Promise.all([catalogRequest, reloadSettings()])
  }, [reloadSettings])

  const reloadAdminAccess = useCallback(async () => {
    if (isDemo && demoSettings) {
      setIsAdmin(false)
      setAdminAccess('denied')
      return
    }
    const requestId = ++adminLoadId.current
    setAdminAccess('checking')
    try {
      const user = await checkAdmin()
      if (requestId !== adminLoadId.current) return
      setIsAdmin(!!user)
      setAdminAccess(user ? 'ready' : 'denied')
    } catch {
      if (requestId === adminLoadId.current) { setIsAdmin(false); setAdminAccess('error') }
    }
  }, [demoSettings])

  useEffect(initTelegram, [])
  useEffect(() => {
    let observed = telegram()?.initData ?? ''
    const sync = () => {
      const next = telegram()?.initData ?? ''
      if (next === observed) return
      observed = next
      cartQuoteAttempt.current++
      setCartCodeBusy(false)
      setCartCodeError('')
      setAppliedCartQuote(null)
    }
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync) }
  }, [])
  useEffect(() => { document.title = `${displayName} — магазин` }, [displayName])
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== null && event.key !== favoritesKey(isDemo)) return
      const saved = readFavorites(isDemo)
      if (saved.ok) setFavorites(saved.ids)
      else { setFavoritesError(saved.error); setFavoriteRetry(current => current ?? { type: 'sync' }) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    setCartState(cartStorage.save(cartStorage.read()).state)
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === `forma:${cartStorage.key}` || event.key === `forma:${cartStorage.metadataKey}`) setCartState(cartStorage.read())
    }
    const remember = () => {
      rememberCheckout()
    }
    window.addEventListener('storage', sync)
    window.addEventListener('pagehide', remember)
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('pagehide', remember) }
  }, [cartStorage])
  useEffect(() => {
    if (catalogResolved) reconcileFavorites()
  }, [catalogResolved, products])
  useEffect(() => {
    if (!isDemo) void reloadCatalog()
    else void reloadSettings()
    void reloadAdminAccess()
    return () => { catalogLoadId.current++; settingsLoadId.current++; adminLoadId.current++ }
  }, [reloadCatalog, reloadSettings, reloadAdminAccess])
  useEffect(() => { const update = () => { rememberCheckout(); setView(getView()); setModal(null); setAdminOpen(false) }; window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update) }, [cartStorage])
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 2800); return () => window.clearTimeout(timer) }, [toast])
  useEffect(() => {
    const app = telegram()
    if (!app?.isVersionAtLeast('6.1')) return
    const back = () => { if (modal) closeModal(); else if (adminOpen) setAdminOpen(false); else navigate('catalog') }
    if (modal || adminOpen || view !== 'catalog') app.BackButton.show(); else app.BackButton.hide()
    app.BackButton.onClick(back)
    return () => app.BackButton.offClick(back)
  }, [view, modal, adminOpen])

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = cart.reduce((sum, item) => sum + toMinorUnits(products.find(p => p.id === item.productId)!.price) * item.quantity, 0) / 100
  const currentCartKey = JSON.stringify(cart)
  const loyaltyKey = JSON.stringify(settings.loyaltyProgram)
  const cartQuoteIdentity = JSON.stringify([currentCartKey, toMinorUnits(subtotal), normalizeDistributorCode(distributorCode), telegram()?.initData ?? '', loyaltyKey, isDemo])
  cartQuoteIdentityRef.current = cartQuoteIdentity
  const cartAppliedDiscount = effectiveDiscount(appliedCartQuote?.quote ?? {})
  const cartQuote = appliedCartQuote?.cartKey === currentCartKey
    && appliedCartQuote.auth === (telegram()?.initData ?? '') && appliedCartQuote.loyaltyKey === loyaltyKey
    && toMinorUnits(appliedCartQuote.quote.subtotal) === toMinorUnits(subtotal)
    && (cartAppliedDiscount?.source === 'loyalty' || appliedCartQuote.quote.discount?.code === distributorCode)
    ? appliedCartQuote.quote : null
  useEffect(() => {
    cartQuoteAttempt.current++
    setCartCodeBusy(false)
    setCartCodeError('')
  }, [cartQuoteIdentity])
  const filterCount = countFilters(filters)
  const visibleProducts = useMemo(() => {
    let list = products.filter(p => (view !== 'favorites' || favorites.includes(p.id)) && (view === 'favorites' || category === null || p.category === category) && `${p.name} ${p.subtitle} ${p.category}`.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')) && matchesFilters(p, filters))
    if (sort === 'price-asc') list = [...list].sort((a, b) => a.price - b.price)
    if (sort === 'price-desc') list = [...list].sort((a, b) => b.price - a.price)
    if (sort === 'new') list = [...list].sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew))
    return list
  }, [view, favorites, category, query, filters, sort, products])
  const visibleCount = formatCount(visibleProducts.length, view !== 'favorites' && category !== null
    ? categoryCountForms(settings, category) : commonCountForms(settings, visibleProducts.map(product => product.category)))
  const cartCountLabel = formatCount(cartCount, commonCountForms(settings, cart.map(item => products.find(product => product.id === item.productId)!.category)))

  function rememberCheckout() {
    const input = checkoutAttempts.current.lastInput
    if (input) cartStorage.rememberAttempt(input.requestId, snapshotForCheckout(input.requestId))
  }
  function snapshotForCheckout(requestId: string): CartSnapshot {
    // An exact request may outlive its cart metadata. Unknown provenance must
    // never borrow today's generations; its receipt can still commit the ledger.
    return cartStorage.snapshotFor(requestId) ?? { items: [], lineIds: {} }
  }
  function closeModal() { rememberCheckout(); setModal(null) }
  function navigate(next: View) { rememberCheckout(); setView(next); setModal(null); setAdminOpen(false); window.location.hash = next; window.scrollTo({ top: 0, behavior: 'instant' }); haptic() }
  function toggleFavorite(id: string, desired?: boolean) {
    const saved = readFavorites(isDemo)
    // Retrying sets the same desired state, including after a successful write
    // whose read-back failed. It must not toggle that write back off.
    const selected = desired ?? !(saved.ok ? saved.ids : favorites).includes(id)
    const result = saved.ok ? saveFavorites(saved, selected ? saved.ids.includes(id) ? saved.ids : [...saved.ids, id] : saved.ids.filter(value => value !== id), isDemo) : saved
    if (result.ok) {
      setFavorites(result.ids); setFavoritesError(''); setFavoriteRetry(null); haptic()
    } else {
      if (result.current) setFavorites(result.current.ids)
      setFavoritesError(result.error); setFavoriteRetry({ type: 'selection', id, selected })
    }
  }
  function reconcileFavorites() {
    const saved = readFavorites(isDemo)
    const result = saved.ok && catalogResolved
      ? saveFavorites(saved, saved.ids.filter(id => products.some(product => product.id === id)), isDemo)
      : saved
    if (result.ok) {
      setFavorites(result.ids)
      if (saved.ok && result.ids.length < saved.ids.length) setFavoritesNotice(true)
      return true
    }
    if (result.current) setFavorites(result.current.ids)
    setFavoritesError(result.error); setFavoriteRetry(current => current ?? { type: 'cleanup' })
    return false
  }
  function retryFavorites() {
    if (favoriteRetry?.type === 'selection') { toggleFavorite(favoriteRetry.id, favoriteRetry.selected); return }
    if (reconcileFavorites()) { setFavoritesError(''); setFavoriteRetry(null) }
  }
  function resetFilters() { setCategory(null); setQuery(''); setFilters(initialFilters); setSort('default') }
  function orderPlaced(order: Order, snapshot: CartSnapshot, requestId?: string): boolean {
    const result = cartStorage.applyOrder(order, snapshot, requestId)
    setCartState(result.state)
    setAppliedCartQuote(null)
    setToast(`Заказ № ${order.number} оформлен`)
    return result.durable
  }
  function orderRejected(requestId: string): boolean {
    const durable = cartStorage.forgetAttempt(requestId)
    setCartState(cartStorage.read())
    return durable
  }
  function prepareCheckout(requestId: string, snapshot: CartSnapshot): boolean {
    // A failed pre-POST session write can leave a prepared snapshot without an
    // unknown server mutation. A new manual attempt must use the current cart
    // generation; exact retries keep their original persisted snapshot.
    const recovering = checkoutAttempts.current.lastInput?.requestId === requestId
    if (!recovering && !cartStorage.forgetAttempt(requestId)) return false
    return cartStorage.rememberAttempt(requestId, recovering ? snapshotForCheckout(requestId) : snapshot)
  }
  function openCheckout() {
    const state = cartStorage.read()
    // This is the basis for a new manual purchase only. Exact recovery resolves
    // its request-bound snapshot separately, including conservative unknowns.
    checkoutCartSnapshot.current = state
    setCartState(state)
    setModal({ type: 'checkout' })
  }
  function addToCart(productId: string, size: string, color: string, origin: HTMLElement | null) {
    const item: CartItem = { productId, size, color, quantity: 1 }
    const result = cartStorage.add(item)
    setCartState(result.state)
    setAppliedCartQuote(null)
    if (result.error) return result.error
    animateProductToCart(origin)
    setToast('Добавлено в корзину'); haptic(); return true
  }
  function updateQuantity(item: CartItem, delta: number) { setCartState(cartStorage.changeQuantity(item, delta).state); setAppliedCartQuote(null); haptic() }
  function removeCartItem(item: CartItem) { setCartState(cartStorage.remove(item).state); setAppliedCartQuote(null) }
  function saveDistributorCode(code: string): boolean {
    if (!persist('distributor-code', code)) return false
    setDistributorCode(code)
    setAppliedCartQuote(null)
    return true
  }
  function useDistributorCode(code: string) { persist('distributor-code', code); setDistributorCode(code) }
  async function applySavedDistributorCode() {
    const code = normalizeDistributorCode(distributorCode)
    const auth = telegram()?.initData ?? ''
    const capturedIdentity = cartQuoteIdentityRef.current
    const requestId = ++cartQuoteAttempt.current
    const ownsRequest = () => requestId === cartQuoteAttempt.current
      && capturedIdentity === cartQuoteIdentityRef.current
      && auth === (telegram()?.initData ?? '')
    if (isDemo || !code || !auth || !cart.length) return
    const expectedSubtotal = toMinorUnits(subtotal)
    setCartCodeBusy(true)
    setCartCodeError('')
    setAppliedCartQuote(null)
    try {
      const quote = await quoteOrder(cart, code)
      if (!ownsRequest()) return
      if (toMinorUnits(quote.subtotal) !== expectedSubtotal) {
        setCartCodeError('Цены товаров изменились. Обновите корзину и задействуйте код повторно.')
        return
      }
      setAppliedCartQuote({ cartKey: currentCartKey, auth, loyaltyKey, quote })
    } catch (cause) {
      if (ownsRequest()) setCartCodeError(cause instanceof Error ? cause.message : 'Не удалось рассчитать скидку. Повторите попытку.')
    } finally {
      if (ownsRequest()) setCartCodeBusy(false)
    }
  }

  if (modal?.type === 'checkout' && !checkoutAttempts.current.lastInput) checkoutCartSnapshot.current = cartState
  const checkoutSnapshot = checkoutCartSnapshot.current ?? cartState

  const product = modal?.type === 'product' ? products.find(p => p.id === modal.id) : undefined
  const favoritesWarning = favoritesError && <div className="store-notice favorites-save-warning" role="alert"><p>{favoritesError}</p><button onClick={retryFavorites}>Повторить действие с избранным</button></div>

  return <>
    <div className="store-backdrop" aria-hidden="true" />
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); const main = document.getElementById('main-content'); main?.focus({ preventScroll: true }); main?.scrollIntoView({ block: 'start', behavior: 'instant' }) }}>К содержимому</a>
    <div className="app-shell">
      <header className="app-header">
        <button className="brand" aria-label={`${displayName}, открыть каталог`} onClick={() => navigate('catalog')}>
          <span className="brand-name" data-localize={false}>{displayName}</span>
          {showBrandArtwork && <img className="brand-snake-icon" src="/brand-cobra.svg" alt="" aria-hidden="true" draggable={false} />}
        </button>
        <div className="header-actions"><button className="delivery-shortcut glass" aria-label="Доставка — условия" onClick={() => setModal({ type: 'delivery' })}><MapPin size={15} /><span>Доставка</span><ChevronDown size={13} /></button><button className="icon-button glass" aria-label="Помощь и поддержка" onClick={() => setModal({ type: 'support' })}><MessageCircle size={20} /></button></div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {settingsError && <div className="store-notice settings-load-warning" role="status"><p>{settingsError}</p><button disabled={settingsLoading} onClick={() => void reloadSettings()}>{settingsLoading ? 'Загрузка…' : 'Повторить загрузку настроек'}</button></div>}
        {modal?.type !== 'product' && favoritesWarning}
        {adminOpen && isAdmin ? <AdminPanel onClose={() => setAdminOpen(false)} onCatalogChanged={reloadCatalog} /> : <>
        {(view === 'catalog' || view === 'favorites') && <>
          <div className="catalog-top"><div className="section-title"><h1 id="catalog-heading">{view === 'favorites' ? 'Избранное' : 'Каталог'}</h1><span className="product-count">{visibleCount}</span></div><button className="catalog-favorites text-link" onClick={() => navigate(view === 'favorites' ? 'catalog' : 'favorites')}>{view === 'favorites' ? <><ArrowLeft size={15} />В каталог</> : <><Heart size={16} />Избранное{favorites.length > 0 && ` · ${favorites.length}`}</>}</button></div>

          {favoritesNotice && <div className="store-notice favorites-cleanup-notice" role="status"><p>Недоступные товары убраны из избранного.</p><button aria-label="Закрыть уведомление об избранном" onClick={() => setFavoritesNotice(false)}><X size={18} /></button></div>}

          {view === 'catalog' && <nav className="categories glass glass-navigation" aria-label="Категории каталога">{categories.map(c => <button key={c.value === null ? 'all' : `category:${c.value}`} data-localize={false} className={category === c.value ? 'active' : ''} aria-pressed={category === c.value} onClick={event => { setCategory(c.value); haptic(); event.currentTarget.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' }) }}>{c.label}</button>)}</nav>}

          <div className="catalog-toolbar"><div className="search-field glass"><Search size={19} /><label className="sr-only" htmlFor="product-search">Поиск по каталогу</label><input ref={searchInput} id="product-search" type="search" placeholder="Поиск по каталогу" value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" />{query && <button aria-label="Очистить поиск" onClick={() => { setQuery(''); searchInput.current?.focus({ preventScroll: true }) }}><X size={17} /></button>}</div><button className={`filter-button glass ${filterCount ? 'has-filters' : ''}`} aria-label="Фильтры" onClick={() => setModal({ type: 'filters' })}><SlidersHorizontal size={18} /><span>Фильтры</span>{filterCount > 0 && <b>{filterCount}</b>}</button><SortControl value={sort} onChange={setSort} /></div>

          <div className="catalog-terms"><PurchaseTerms /></div>

          {filterCount > 0 && <div className="active-filters"><span>{filters.onlyNew ? 'Новинки' : 'Фильтры применены'}{filters.size && ` · ${filters.size}`}{filters.onlySale && ' · Со скидкой'}{filters.maxPrice < 20000 && ` · до ${formatPrice(filters.maxPrice)}`}</span><button onClick={() => setFilters(initialFilters)} aria-label="Сбросить фильтры"><X size={15} /></button></div>}

          {catalogLoading ? <div className="product-grid" aria-busy="true"><p className="sr-only" role="status">Загрузка каталога…</p>{[1,2,3,4].map(n => <div className="catalog-skeleton" key={n}><div /><span /></div>)}</div> : catalogError ? <div className="empty-state" role="alert"><h2>Каталог недоступен</h2><p>{catalogError}</p><button className="primary-button" onClick={() => void reloadCatalog()}>Повторить</button></div> : visibleProducts.length > 0 ? <div className="product-grid">{visibleProducts.map(p => <ProductCard key={p.id} product={p} favorite={favorites.includes(p.id)} onFavorite={() => toggleFavorite(p.id)} onOpen={() => setModal({ type: 'product', id: p.id })} />)}</div> : !products.length && view !== 'favorites' ? <div className="empty-state"><span className="empty-icon"><ShoppingBag size={32} /></span><h2>В каталоге пока нет товаров</h2>{isAdmin && <button className="primary-button" onClick={() => setAdminOpen(true)}>Добавить товар<Plus size={18} /></button>}</div> : <div className="empty-state"><span className="empty-icon">{view === 'favorites' && !favorites.length ? <Heart size={32} /> : <Search size={32} />}</span><h2>{view === 'favorites' && !favorites.length ? 'В избранном пока нет товаров' : 'Ничего не найдено'}</h2><p>{view === 'favorites' && !favorites.length ? 'Нажмите на сердечко в карточке товара, чтобы сохранить его.' : 'Измените запрос или сбросьте фильтры.'}</p><button className="primary-button" onClick={() => { resetFilters(); if (view === 'favorites' && !favorites.length) navigate('catalog') }}>{view === 'favorites' && !favorites.length ? 'Перейти в каталог' : 'Сбросить фильтры'}<ArrowRight size={18} /></button></div>}
        </>}

        {view === 'cart' && <section className="page-top">
          <div className="section-title"><h1>Корзина</h1><span className="product-count">{cartCountLabel}</span></div>
          {!isDemo && <PendingCheckoutNotice revision={modal?.type ?? 'closed'} onOpen={openCheckout} />}
          {!isDemo && catalogLoading ? <div className="empty-state" aria-busy="true" role="status"><p>Проверяем товары в корзине…</p></div>
            : !isDemo && catalogError ? <div className="empty-state" role="alert"><h2>Не удалось проверить корзину</h2><p>{catalogError}</p><button className="primary-button" onClick={() => { setCatalogLoading(true); void reloadCatalog() }}>Повторить</button></div>
            : storedCart.length ? <div className={`cart-layout ${cart.length ? '' : 'cart-layout-unavailable'}`}>
            <div className="cart-items">{cart.map(item => {
              const p = products.find(p => p.id === item.productId)!
              return <article className="cart-item" key={cartKey(item)}>
                <button className="cart-photo" onClick={() => setModal({ type: 'product', id: p.id })}><ProductMedia image={p.image} name={p.name} action={`Открыть ${p.name}`} /></button>
                <div className="cart-item-content">
                  <button className="product-name" data-localize={false} onClick={() => setModal({ type: 'product', id: p.id })}>{p.name}</button><p data-localize={false}>{item.color} · {item.size}</p><strong>{formatPrice(toMinorUnits(p.price) * item.quantity / 100)}</strong>
                  <div className="quantity-control"><button aria-label={`Уменьшить количество: ${p.name}`} onClick={() => updateQuantity(item, -1)}><Minus size={15} /></button><span>{item.quantity}</span><button aria-label={`Увеличить количество: ${p.name}`} disabled={item.quantity >= 10} onClick={() => updateQuantity(item, 1)}><Plus size={15} /></button></div>
                </div>
                <button className="remove-item" aria-label={`Удалить ${p.name}`} onClick={() => removeCartItem(item)}><X size={18} /></button>
              </article>
            })}
            {unavailableCart.length > 0 && <section className="unavailable-cart" aria-labelledby="unavailable-cart-heading">
              <h2 id="unavailable-cart-heading">Недоступные позиции</h2>
              {unavailableCart.map(item => {
                const product = products.find(candidate => candidate.id === item.productId)
                const removeLabel = product?.name ?? `${item.color}, размер ${item.size}`
                return <article className="cart-item cart-item-unavailable" key={cartKey(item)}>
                  <div className="cart-photo"><ProductMedia image={product?.image ?? ''} name={product?.name ?? 'Товар недоступен'} /></div>
                  <div className="cart-item-content">
                    {product ? <button className="product-name" data-localize={false} onClick={() => setModal({ type: 'product', id: product.id })}>{product.name}</button> : <strong className="cart-unavailable-name">Товар недоступен</strong>}
                    <p><span data-localize={false}>{item.color} · {item.size}</span> · {item.quantity} шт.</p>
                    <p className="cart-unavailable-note">Товар или выбранный вариант больше недоступен.</p>
                  </div>
                  <button className="remove-item" aria-label={`Удалить недоступную позицию: ${removeLabel}`} onClick={() => removeCartItem(item)}><X size={18} /></button>
                </article>
              })}
            </section>}
            </div>
            {cart.length > 0 && <aside className="cart-summary glass"><h2>Сумма заказа</h2><div><span>Товары · {cartCountLabel}</span><span>{formatPrice(cartQuote?.subtotal ?? subtotal)}</span></div>{cartQuote && effectiveDiscount(cartQuote) && <div className="discount-cost"><span>Скидка {effectiveDiscount(cartQuote)!.percent}% — минус {formatPrice(cartQuote.discountAmount)} от цены</span></div>}<div><span>Доставка</span><strong className="free-delivery">Бесплатно</strong></div><div className="cart-total"><strong>{cartQuote ? 'К оплате после примерки' : 'Итого'}</strong><strong>{formatPrice(cartQuote?.total ?? subtotal)}</strong></div><button className="primary-button" onClick={openCheckout}>Оформить заказ<ArrowRight size={18} /></button><p className="summary-note">Оплата после примерки</p>{!isDemo && distributorCode && <><button type="button" className="cart-code-apply" disabled={cartCodeBusy || !(telegram()?.initData ?? '')} aria-busy={cartCodeBusy} onClick={() => void applySavedDistributorCode()}>{cartCodeBusy ? 'Проверяем код…' : cartQuote ? 'Пересчитать скидку' : 'Задействовать код'}</button>{!(telegram()?.initData ?? '') && <p className="cart-code-hint" role="status">Для проверки кода откройте магазин в Telegram.</p>}{cartCodeError && <p className="cart-code-error" role="alert">{cartCodeError}</p>}</>}</aside>}
          </div> : <div className="empty-state"><span className="empty-icon"><ShoppingBag size={33} /></span><h2>Корзина пуста</h2><button className="primary-button" onClick={() => navigate('catalog')}>Перейти в каталог<ArrowRight size={18} /></button></div>}
        </section>}

          {view === 'chat' && <StoreChat faqItems={settings.faqItems} supportContacts={supportContacts} />}
        {view === 'profile' && <StoreProfile onNavigate={navigate} onInfo={type => setModal({ type })} isAdmin={isAdmin} adminAccess={adminAccess} onRetryAdmin={() => void reloadAdminAccess()} onAdmin={() => { setAdminOpen(true); window.scrollTo(0, 0) }} distributorCode={distributorCode} onDistributorCodeChange={saveDistributorCode} demo={isDemo} loyaltyProgram={settings.loyaltyProgram} />}
        </>}
      </main>

    </div>

    <div className="dock-wrap"><nav className="bottom-dock glass glass-navigation" aria-label="Основная навигация" style={{ '--active-tab': Math.max(0, tabs.findIndex(t => t.id === view)) } as React.CSSProperties}><span className="dock-lens" aria-hidden="true" />{tabs.map(({ id, label, Icon }) => { const active = view === id || (view === 'favorites' && id === 'catalog'); return <button key={id} className={active ? 'active' : ''} aria-label={label} aria-current={active ? 'page' : undefined} data-cart-target={id === 'cart' ? '' : undefined} onClick={() => navigate(id)}><span className="dock-icon"><Icon size={21} strokeWidth={active ? 1.9 : 1.65} />{id === 'cart' && cartCount > 0 && <b className="dock-badge">{cartCount}</b>}</span><span className={id === 'chat' ? 'dock-label dock-label-chat' : 'dock-label'}>{id === 'chat' ? <>Связь и<br />частые вопросы</> : label}</span></button> })}</nav></div>
    {toast && <div className="toast glass" role="status"><Check size={18} />{toast}<button onClick={() => { navigate('cart'); setToast('') }}>Открыть<ArrowRight size={14} /></button></div>}

    {modal && <Sheet key={modal.type === 'product' ? modal.id : modal.type} title={modal.type === 'product' ? 'О товаре' : modal.type === 'filters' ? 'Фильтры' : modal.type === 'delivery' ? 'Доставка и примерка' : modal.type === 'checkout' ? 'Оформление' : modal.type === 'about' ? 'О магазине' : 'Поддержка'} onClose={closeModal} wide={modal.type === 'product'}>
      {product && favoritesWarning}
      {product && <ProductDetail product={product} favorite={favorites.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} onAdd={(size, color, origin) => addToCart(product.id, size, color, origin)} onAdded={() => setModal(null)} />}
      {modal.type === 'filters' && <Filters value={filters} products={products} onApply={f => { setFilters(f); setModal(null); haptic() }} />}
      {modal.type === 'delivery' && <DeliveryInfo settings={settings} />}
        {modal.type === 'support' && <div className="info-content"><MessageCircle size={32} className="info-symbol" /><h2>Поддержка</h2><p className="muted">{supportContacts.length > 0 ? 'Для связи используйте контакты магазина.' : 'Чат временно недоступен.'}</p><StoreSupportContacts contacts={supportContacts} /><button className="primary-button" onClick={() => navigate('chat')}>Частые вопросы<ArrowRight size={18} /></button></div>}
      {modal.type === 'checkout' && <Checkout cart={cart} products={products} settings={settings} demo={isDemo} distributorCode={distributorCode} appliedQuote={cartQuote} onQuoteApplied={quote => setAppliedCartQuote({ cartKey: currentCartKey, auth: telegram()?.initData ?? '', loyaltyKey, quote })} onQuoteCleared={() => setAppliedCartQuote(null)} onDistributorCodeChange={useDistributorCode} onRefreshCatalog={() => reloadCatalog(true)} attempts={checkoutAttempts.current} onPrepared={requestId => prepareCheckout(requestId, checkoutSnapshot)} onPlaced={(order: Order, requestId?: string) => orderPlaced(order, requestId ? snapshotForCheckout(requestId) : checkoutSnapshot, requestId)} onRejected={orderRejected} onBack={closeModal} />}
      {modal.type === 'about' && <div className="info-content"><h2 data-localize={false}>{displayName}</h2><p className="muted" data-localize={false}>{settings.categories.join(' · ')}</p><PurchaseTerms />{isDemo && <p className="small-copy">Демо-каталог. Товары и цены приведены для примера.</p>}</div>}
    </Sheet>}
  </>
}

function DeliveryInfo({ settings }: { settings: typeof defaultSettings }) {
  return <div className="info-content"><Truck size={32} className="info-symbol" /><h2>Доставка и примерка</h2><PurchaseTerms /><p className="muted delivery-copy">Укажите адрес при оформлении или заберите заказ в пункте магазина.</p>{settings.pickupAddress ? <div className="checkout-card"><h3>Самовывоз с примеркой</h3><p data-localize={false}>{settings.pickupAddress}</p>{settings.pickupHours && <p className="checkout-hint" data-localize={false}>{settings.pickupHours}</p>}</div> : <p className="checkout-hint">Адрес пункта самовывоза пока не указан.</p>}<details className="product-accordion"><summary>Обмен и возврат<ChevronDown size={16} /></summary><p data-localize={false}>{settings.returnPolicyText}</p></details></div>
}

