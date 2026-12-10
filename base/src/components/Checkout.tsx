import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCheck, Footprints, LoaderCircle, MapPin, Truck } from 'lucide-react'
import { cartKey, formatPrice } from '../data/catalog'
import type { CartItem, Product } from '../data/catalog'
import type { CheckoutAttempts, Order, OrderInput, RejectedCheckout } from '../data/orders'
import { normalizeTelegramUsername, orderContact, validOrderPhone, validTelegramUsername } from '../data/orders'
import type { StoreSettings } from '../data/settings'
import { ApiError, fetchBuyerSession, placeOrder, quoteOrder } from '../lib/api'
import { normalizeDistributorCode, validDistributorCode } from '../data/discounts'
import { effectiveDiscount } from '../data/discounts'
import type { OrderQuote } from '../data/discounts'
import { telegram } from '../lib/telegram'
import { toMinorUnits } from '../lib/money'
import { clearPendingCheckout, markPendingCheckoutRejected, readPendingCheckout, readRejectedCheckout, savePendingCheckout } from '../lib/checkoutStorage'
import '../checkout.css'
import '../discounts.css'

type CheckoutContext = { auth: string; generation: number }
type SubmitOperation = CheckoutContext & { id: number }
type PendingResolution = { input: OrderInput } & ({ accepted: true; order: Order } | ({ accepted: false } & RejectedCheckout))

export function PurchaseTerms() {
  return <div className="purchase-terms"><span><Truck size={17} aria-hidden="true" />Доставка бесплатно</span><span><Footprints size={17} aria-hidden="true" />Оплата после примерки</span></div>
}

export function Checkout({ cart, products, settings, demo, distributorCode, appliedQuote, onQuoteApplied, onQuoteCleared, onDistributorCodeChange, onRefreshCatalog, attempts, onPrepared, onPlaced, onRejected, onBack }: {
  cart: CartItem[]; products: Product[]; settings: StoreSettings; demo: boolean
  distributorCode: string; onDistributorCodeChange: (code: string) => void
  appliedQuote: OrderQuote | null; onQuoteApplied: (quote: OrderQuote) => void; onQuoteCleared: () => void
  onRefreshCatalog: () => Promise<void>
  attempts: CheckoutAttempts
  onPrepared?: (requestId: string) => boolean
  onPlaced: (order: Order, requestId?: string) => boolean | void
  onRejected?: (requestId: string) => boolean
  onBack: () => void
}) {
  const prefix = useId()
  const [authSnapshot, setAuthSnapshot] = useState(() => window.Telegram?.WebApp?.initData ?? '')
  const [verifiedAuth, setVerifiedAuth] = useState('')
  const [recovery] = useState(() => attempts.lastInput && attempts.authSnapshot === authSnapshot
    ? { input: attempts.lastInput, quote: attempts.lastQuote } : null)
  const [pendingInput, setPendingInput] = useState<OrderInput | null>(recovery?.input ?? null)
  const [buyerId, setBuyerId] = useState<number | null>(null)
  const [sessionState, setSessionState] = useState<'checking' | 'ready' | 'error'>(!demo && authSnapshot ? 'checking' : 'ready')
  const [sessionError, setSessionError] = useState('')
  const [sessionVersion, setSessionVersion] = useState(0)
  const [step, setStep] = useState(recovery ? 2 : 0)
  const [name, setName] = useState(() => recovery?.input.customer.name ?? telegram()?.initDataUnsafe?.user?.first_name?.slice(0, 80) ?? '')
  const [phone, setPhone] = useState(recovery?.input.customer.phone ?? '')
  const [telegramUsername, setTelegramUsername] = useState(recovery?.input.customer.telegramUsername ?? '')
  const [contactMethod, setContactMethod] = useState<'phone' | 'telegram'>(recovery?.input.customer.telegramUsername ? 'telegram' : 'phone')
  const [method, setMethod] = useState<'delivery' | 'pickup'>(recovery?.input.fulfillment.method ?? 'delivery')
  const [address, setAddress] = useState(recovery?.input.fulfillment.method === 'delivery' ? recovery.input.fulfillment.address : '')
  const [comment, setComment] = useState(recovery?.input.comment ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<Order | null>(null)
  const [codeError, setCodeError] = useState('')
  const [loyaltyRetry, setLoyaltyRetry] = useState(0)
  const [quoting, setQuoting] = useState(false)
  const [priceMismatch, setPriceMismatch] = useState(false)
  const [refreshingPrices, setRefreshingPrices] = useState(false)
  const [resolution, setResolution] = useState<PendingResolution | null>(null)
  const visibleSubtotal = cart.reduce((sum, line) => sum + toMinorUnits(products.find(product => product.id === line.productId)?.price ?? 0) * line.quantity, 0) / 100
  const itemsKey = JSON.stringify(cart)
  const initialCodeDraft = recovery ? recovery.input.distributorCode ?? '' : distributorCode
  const [codeDraft, setCodeDraft] = useState(initialCodeDraft)
  const matchesInitialCode = appliedQuote?.appliedDiscount?.source === 'loyalty'
    ? true
    : appliedQuote?.discount?.code === initialCodeDraft
  const initialQuote = recovery?.quote?.subtotal === visibleSubtotal ? recovery.quote
    : appliedQuote?.subtotal === visibleSubtotal && matchesInitialCode ? appliedQuote : null
  const initialQuoteKey = JSON.stringify([itemsKey, visibleSubtotal, normalizeDistributorCode(initialCodeDraft)])
  const [applied, setApplied] = useState<{ key: string; quote: OrderQuote } | null>(() => initialQuote ? { key: initialQuoteKey, quote: initialQuote } : null)
  const quoteGeneration = useRef(0)
  const form = useRef<HTMLFormElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const context = useRef<CheckoutContext>({ auth: authSnapshot, generation: 0 })
  const submitSequence = useRef(0)
  const pending = useRef<SubmitOperation | null>(null)
  const mounted = useRef(true)
  const activeCart = pendingInput?.items ?? cart
  const lines = activeCart.flatMap(item => { const product = products.find(p => p.id === item.productId); return product ? [{ ...item, product }] : [] })
  const subtotal = lines.reduce((sum, line) => sum + toMinorUnits(line.product.price) * line.quantity, 0) / 100
  const candidate = normalizeDistributorCode(codeDraft)
  const quoteKey = JSON.stringify([itemsKey, subtotal, candidate])
  const quote = applied?.key === quoteKey ? applied.quote : null
  const pickupAvailable = settings.pickupAddress.trim().length > 0
  const currentQuoteDiscount = effectiveDiscount(quote ?? {})
  const autoQuoteIdentity = JSON.stringify([authSnapshot, demo, sessionState, verifiedAuth, step, itemsKey, subtotal, candidate, settings.loyaltyProgram, pendingInput?.requestId ?? null, !!quote, loyaltyRetry, refreshingPrices])
  const autoQuoteIdentityRef = useRef(autoQuoteIdentity)
  autoQuoteIdentityRef.current = autoQuoteIdentity
  const total = pendingInput?.expectedTotal ?? quote?.total ?? subtotal
  const codesAvailable = !demo && !!window.Telegram?.WebApp?.initData
  const requiresLoyaltyQuote = codesAvailable && settings.loyaltyProgram.enabled && !candidate
  const steps = ['Контакты', 'Получение', 'Обзор']

  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: 'nearest' }) }, [step, receipt])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; context.current.generation += 1; quoteGeneration.current += 1 } }, [])
  useEffect(() => {
    const sync = () => {
      const auth = window.Telegram?.WebApp?.initData ?? ''
      if (auth === context.current.auth) return
      context.current = { auth, generation: context.current.generation + 1 }
      // Old network operations retain their own ledger, but no longer own this UI or submit gate.
      pending.current = null
      quoteGeneration.current += 1
      setBusy(false); setQuoting(false); setRefreshingPrices(false)
      setApplied(null); onQuoteCleared(); setCodeError(''); setPriceMismatch(false); setError(''); setErrors({}); setResolution(null)
      setAuthSnapshot(auth)
    }
    sync()
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])
  useEffect(() => {
    if (demo || !authSnapshot) { setBuyerId(null); setSessionState('ready'); return }
    const captured = { ...context.current }
    if (captured.auth !== authSnapshot) return
    let cancelled = false
    setSessionState('checking')
    setSessionError('')
    setBuyerId(null)
    void fetchBuyerSession().then(user => {
      if (cancelled || !isCurrentContext(captured)) return
      const saved = readPendingCheckout(user.id)
      const rejection = saved ? readRejectedCheckout(user.id) : null
      setReceipt(null)
      setResolution(null)
      if (attempts.buyerId !== user.id) { attempts.lastInput = null; attempts.lastQuote = null; attempts.ids.clear() }
      // A memory draft is only usable under the same verified account and credential snapshot.
      const input = saved ?? (attempts.buyerId === user.id && attempts.authSnapshot === authSnapshot ? attempts.lastInput : null)
      if (input) {
        attempts.lastInput = input
        attempts.buyerId = user.id
        attempts.authSnapshot = authSnapshot
        setPendingInput(input)
        if (rejection) { setResolution({ input, accepted: false, ...rejection }); setError(rejection.message) }
        setName(input.customer.name)
        setPhone(input.customer.phone ?? '')
        setTelegramUsername(input.customer.telegramUsername ?? '')
        setContactMethod(input.customer.telegramUsername ? 'telegram' : 'phone')
        setMethod(input.fulfillment.method)
        setAddress(input.fulfillment.method === 'delivery' ? input.fulfillment.address : '')
        setComment(input.comment)
        setCodeDraft(input.distributorCode ?? '')
        setStep(2)
      } else {
        setPendingInput(null)
        if (attempts.buyerId !== user.id) {
          attempts.lastInput = null; attempts.lastQuote = null; attempts.ids.clear()
          setName(user.firstName.slice(0, 80)); setPhone(''); setTelegramUsername(''); setContactMethod('phone')
          setMethod('delivery'); setAddress(''); setComment(''); setApplied(null); onQuoteCleared(); setStep(0); setErrors({}); setError('')
          if (attempts.buyerId !== undefined) setCodeDraft('')
        }
      }
      attempts.buyerId = user.id
      attempts.authSnapshot = authSnapshot
      setBuyerId(user.id)
      setVerifiedAuth(authSnapshot)
      setSessionState('ready')
    }).catch(cause => {
      if (!cancelled && isCurrentContext(captured)) { setSessionState('error'); setSessionError(cause instanceof Error ? cause.message : 'Не удалось проверить аккаунт. Повторите попытку.') }
    })
    return () => { cancelled = true }
  }, [authSnapshot, demo, attempts, sessionVersion])
  useEffect(() => {
    if (demo || !settings.loyaltyProgram.enabled || !authSnapshot || authSnapshot !== (window.Telegram?.WebApp?.initData ?? '')
      || step !== 2 || pendingInput || candidate || quote || refreshingPrices || sessionState !== 'ready' || verifiedAuth !== authSnapshot) return
    const captured = { ...context.current }
    const identity = autoQuoteIdentity
    const current = ++quoteGeneration.current
    const ownsQuote = () => current === quoteGeneration.current && autoQuoteIdentityRef.current === identity && isCurrentContext(captured)
    setQuoting(true)
    setCodeError('')
    void quoteOrder(cart).then(result => {
      if (!ownsQuote()) return
      if (toMinorUnits(result.subtotal) !== toMinorUnits(subtotal)) {
        setPriceMismatch(true)
        setCodeError('Цены товаров изменились. Обновите цены и пересчитайте скидку.')
        return
      }
      setQuoting(false)
      setApplied({ key: quoteKey, quote: result })
      onQuoteApplied(result)
    }).catch(cause => {
      if (ownsQuote()) setCodeError(cause instanceof Error ? cause.message : 'Не удалось рассчитать скидку уровня. Повторите попытку.')
    }).finally(() => { if (ownsQuote()) setQuoting(false) })
    return () => {
      if (quoteGeneration.current === current) { quoteGeneration.current++; setQuoting(false) }
    }
  }, [autoQuoteIdentity])
  function isCurrentContext(captured: CheckoutContext) {
    return mounted.current && captured.auth === context.current.auth && captured.generation === context.current.generation
      && captured.auth === (window.Telegram?.WebApp?.initData ?? '')
  }

  function isCurrentSubmit(operation: SubmitOperation) {
    return pending.current === operation && isCurrentContext(operation)
  }

  function forgetAttempt(input: OrderInput, buyer: number) {
    if (attempts.buyerId !== buyer) return
    for (const [fingerprint, requestId] of attempts.ids) if (requestId === input.requestId) attempts.ids.delete(fingerprint)
    if (attempts.lastInput?.requestId === input.requestId) { attempts.lastInput = null; attempts.lastQuote = null }
  }

  function tryClearAttempt(input: OrderInput, buyer: number) {
    try { return clearPendingCheckout(buyer, input.requestId) } catch { return false }
  }

  function coordinateOrder(order: Order, input: OrderInput) {
    try { return onPlaced(order, input.requestId) !== false } catch { return false }
  }

  function finishRejectedAttempt(input: OrderInput, buyer: number, rejection: RejectedCheckout) {
    try {
      markPendingCheckoutRejected(buyer, input, rejection)
      if (onRejected?.(input.requestId) === false) return false
      return clearPendingCheckout(buyer, input.requestId)
    } catch { return false }
  }

  function resolveAttempt() {
    const captured = { ...context.current }
    if (!resolution || !buyerId || pending.current || !isCurrentContext(captured) || sessionState !== 'ready' || verifiedAuth !== captured.auth) return
    const completed = resolution.accepted
      ? coordinateOrder(resolution.order, resolution.input) && tryClearAttempt(resolution.input, buyerId)
      : finishRejectedAttempt(resolution.input, buyerId, resolution)
    if (!completed) return
    forgetAttempt(resolution.input, buyerId)
    setPendingInput(null); setResolution(null)
    setError(resolution.accepted ? '' : resolution.message)
    setPriceMismatch(!resolution.accepted && resolution.priceMismatch)
  }

  async function applyCode() {
    const captured = { ...context.current }
    if (pending.current || pendingInput || refreshingPrices || !codesAvailable || !isCurrentContext(captured) || verifiedAuth !== captured.auth || sessionState !== 'ready') return
    const current = ++quoteGeneration.current
    const ownsQuote = () => current === quoteGeneration.current && isCurrentContext(captured)
    setApplied(null)
    onQuoteCleared()
    setCodeError('')
    setPriceMismatch(false)
    if (!validDistributorCode(candidate)) { setQuoting(false); setCodeError('От 3 до 32 символов: латинские буквы, цифры, дефис или подчёркивание.'); return }
    setQuoting(true)
    try {
      const result = await quoteOrder(cart, candidate)
      if (!ownsQuote()) return
      if (toMinorUnits(result.subtotal) !== toMinorUnits(subtotal)) {
        setPriceMismatch(true)
        setCodeError('Цены товаров изменились. Обновите цены и примените код заново.')
        return
      }
      setApplied({ key: quoteKey, quote: result })
      onQuoteApplied(result)
      setCodeDraft(candidate)
      onDistributorCodeChange(candidate)
    } catch (cause) {
      if (ownsQuote()) setCodeError(cause instanceof Error ? cause.message : 'Не удалось рассчитать скидку. Повторите попытку.')
    } finally { if (ownsQuote()) setQuoting(false) }
  }

  function editCode(value: string) {
    quoteGeneration.current += 1
    setQuoting(false)
    setCodeDraft(value)
    setApplied(null)
    onQuoteCleared()
    setCodeError('')
    setPriceMismatch(false)
    setError('')
  }

  function removeCode() { editCode(''); onDistributorCodeChange('') }

  async function refreshPrices() {
    const captured = { ...context.current }
    if (refreshingPrices || pending.current || pendingInput || !isCurrentContext(captured)) return
    const current = ++quoteGeneration.current
    const ownsRefresh = () => current === quoteGeneration.current && isCurrentContext(captured)
    setQuoting(false)
    setApplied(null)
    onQuoteCleared()
    setRefreshingPrices(true)
    try {
      await onRefreshCatalog()
      if (ownsRefresh()) { setPriceMismatch(false); setCodeError(''); setError('') }
    } catch (cause) {
      if (ownsRefresh()) setCodeError(cause instanceof Error ? cause.message : 'Не удалось обновить цены. Повторите попытку.')
    } finally { if (ownsRefresh()) setRefreshingPrices(false) }
  }

  function validate() {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Укажите имя.'
    if (contactMethod === 'phone' && !validOrderPhone(phone)) next.phone = 'Укажите телефон с кодом страны или города.'
    if (contactMethod === 'telegram' && !validTelegramUsername(telegramUsername)) next.telegramUsername = 'Укажите Telegram @username, без ссылки и пробелов.'
    if (step > 0 && method === 'delivery' && address.trim().length < 10) next.address = 'Укажите город, улицу, дом и квартиру, если есть.'
    if (step > 0 && method === 'pickup' && !settings.pickupAddress.trim()) next.method = 'Адрес пункта самовывоза пока не указан.'
    setErrors(next)
    if (Object.keys(next).length) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    return !Object.keys(next).length
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const captured = { ...context.current }
    if (!isCurrentContext(captured) || captured.auth !== authSnapshot) return
    if (resolution) { resolveAttempt(); return }
    if (pending.current || sessionState !== 'ready' || (!pendingInput && !validate())) return
    setError('')
    if (step < 2) { setStep(step + 1); return }
    if (demo) { setError('В демо-режиме заказы не оформляются.'); return }
    if (!window.Telegram?.WebApp?.initData) { setError('Для оформления откройте магазин в Telegram.'); return }
    if (!buyerId) { setError('Не удалось подтвердить аккаунт покупателя. Повторите проверку.'); return }
    if (!pendingInput && !lines.length) { setError('В корзине нет товаров.'); return }
    if (!pendingInput && (quoting || (candidate && !quote) || (requiresLoyaltyQuote && !quote))) {
      setCodeError(candidate ? 'Примените код или уберите его, чтобы оформить заказ.' : 'Дождитесь расчёта скидки уровня.')
      return
    }
    const customer = contactMethod === 'telegram'
      ? { name: name.trim(), telegramUsername: normalizeTelegramUsername(telegramUsername) }
      : { name: name.trim(), phone: phone.trim() }
    const input = { items: cart, expectedTotal: total, ...(quote?.discount ? { distributorCode: quote.discount.code } : {}), customer, fulfillment: method === 'pickup' ? { method: 'pickup' as const } : { method: 'delivery' as const, address: address.trim() }, comment: comment.trim() }
    let body = pendingInput
    if (!body) {
      const fingerprint = JSON.stringify(input)
      let requestId = attempts.ids.get(fingerprint)
      if (!requestId) { requestId = crypto.randomUUID(); attempts.ids.set(fingerprint, requestId) }
      body = { ...input, requestId }
    }
    const operation = { ...captured, id: ++submitSequence.current }
    pending.current = operation
    setBusy(true)
    let sent = false
    try {
      const user = await fetchBuyerSession()
      // Closing before a mutation starts cancels this continuation. A sent mutation
      // still reports its eventual result to App and retains its exact persisted body.
      if (!isCurrentSubmit(operation)) return
      if (user.id !== buyerId) throw new Error('Аккаунт изменился. Закройте оформление и откройте его снова.')
      if (onPrepared && !onPrepared(body.requestId)) throw new Error('Не удалось сохранить попытку оформления на устройстве. Заказ не отправлен. Повторите попытку.')
      try { savePendingCheckout(buyerId, body) } catch { throw new Error('Не удалось сохранить попытку оформления на устройстве. Заказ не отправлен. Повторите попытку.') }
      attempts.lastInput = body
      attempts.lastQuote = quote
      attempts.buyerId = buyerId
      attempts.authSnapshot = authSnapshot
      if (isCurrentSubmit(operation)) setPendingInput(body)
      sent = true
      const order = await placeOrder(body)
      // The durable cart receipt commits before the recovery body can disappear.
      const cleared = coordinateOrder(order, body) && tryClearAttempt(body, buyerId)
      if (cleared) forgetAttempt(body, buyerId)
      if (isCurrentSubmit(operation)) {
        setReceipt(order)
        setPendingInput(cleared ? null : body)
        setResolution(cleared ? null : { input: body, accepted: true, order })
      }
    } catch (cause) {
      // Authentication/rate-limit failures on a retry do not resolve an earlier lost response.
      const rejected = sent && cause instanceof ApiError && (cause.status === 409 || (!pendingInput && cause.status === 400))
      const message = cause instanceof Error ? cause.message : 'Не удалось оформить заказ. Повторите попытку.'
      const rejection = { message, priceMismatch: cause instanceof ApiError && cause.status === 409 }
      const cleared = rejected && finishRejectedAttempt(body, buyerId, rejection)
      if (cleared) forgetAttempt(body, buyerId)
      if (isCurrentSubmit(operation)) {
        if (rejected) {
          setPendingInput(cleared ? null : body)
          setResolution(cleared ? null : { input: body, accepted: false, ...rejection })
        }
        if (cleared && cause instanceof ApiError && cause.status === 409) setPriceMismatch(true)
        setError(message)
      }
    } finally {
      if (pending.current === operation) {
        pending.current = null
        if (isCurrentContext(operation)) setBusy(false)
      }
    }
  }

  const currentAuth = window.Telegram?.WebApp?.initData ?? ''
  if (!demo && ((authSnapshot && (sessionState !== 'ready' || verifiedAuth !== authSnapshot)) || (verifiedAuth && verifiedAuth !== currentAuth))) return <section className="checkout-content">
    <h2 ref={heading} tabIndex={-1}>Оформление</h2>
    {sessionState === 'error' ? <div className="checkout-error" role="alert"><p>{sessionError}</p><button type="button" className="checkout-back" onClick={() => setSessionVersion(value => value + 1)}>Повторить проверку</button></div>
      : <p className="checkout-hint" role="status">{currentAuth ? 'Проверяем аккаунт…' : 'Для оформления откройте магазин в Telegram.'}</p>}
    <button type="button" className="checkout-back" onClick={onBack}>Назад</button>
  </section>

  if (receipt) {
    const receiptDiscount = effectiveDiscount(receipt)
    return <section className="checkout-content checkout-success">
    <CheckCheck size={34} aria-hidden="true" />
    <h2 ref={heading} tabIndex={-1}>Заказ оформлен</h2>
    <p className="checkout-subtitle">№ {receipt.number} · Ожидает подтверждения</p>
    <div className="checkout-card"><dl className="checkout-details">{receiptDiscount && <div><dt>Товары</dt><dd>{formatPrice(receipt.subtotal ?? receipt.items.reduce((sum, item) => sum + toMinorUnits(item.lineTotal), 0) / 100)}</dd></div>}{receiptDiscount && <div className="discount-cost"><dt className="sr-only">Скидка</dt><dd>Скидка {receiptDiscount.percent}% — минус {formatPrice(receipt.discountAmount ?? 0)} от цены{receiptDiscount.source === 'loyalty' ? ` · уровень ${receiptDiscount.levelName}` : ` · код ${receiptDiscount.code}`}</dd></div>}<div><dt>К оплате после примерки</dt><dd>{formatPrice(receipt.total)}</dd></div><div><dt>Контакт</dt><dd>{orderContact(receipt.customer)}</dd></div><div><dt>Получение</dt><dd>{receipt.fulfillment.method === 'pickup' ? 'Самовывоз с примеркой' : 'Доставка по адресу'}</dd></div><div><dt>Адрес</dt><dd>{receipt.fulfillment.address}</dd></div></dl></div>
    <PurchaseTerms />
    <p className="checkout-hint">Предоплата не списывалась. Заказ доступен в профиле.</p>
    {resolution && <div className="checkout-error" role="alert"><p>Заказ сохранён. Не удалось завершить попытку на устройстве.</p><button type="button" className="checkout-back" onClick={resolveAttempt}>Завершить попытку</button></div>}
    <button type="button" className="primary-button" onClick={onBack}>Готово<Check size={18} /></button>
  </section>
  }

  return <form ref={form} className="checkout-content" onSubmit={submit} noValidate aria-busy={busy} data-pending={pendingInput ? '' : undefined}>
    <ol className="checkout-progress" aria-label="Шаги оформления">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={index < step ? 'complete' : ''}>{index < step ? <Check size={13} aria-hidden="true" /> : <span aria-hidden="true" />}{label}</li>)}</ol>
    <h2 ref={heading} tabIndex={-1}>{steps[step]}</h2>
    <fieldset disabled={busy || refreshingPrices || sessionState !== 'ready' || !!pendingInput}>
      {step === 0 && <div className="checkout-fields">
        <div className="checkout-field"><label htmlFor={`${prefix}-name`}>Имя</label><input id={`${prefix}-name`} value={name} onChange={event => { setName(event.target.value); setErrors(current => ({ ...current, name: '' })) }} maxLength={80} autoComplete="name" required aria-invalid={!!errors.name} aria-describedby={errors.name ? `${prefix}-name-error` : undefined} />{errors.name && <span id={`${prefix}-name-error`} className="checkout-field-error">{errors.name}</span>}</div>
        <fieldset className="checkout-contact-methods"><legend>Способ связи</legend><div>{(['phone', 'telegram'] as const).map(value => <label key={value}><input type="radio" name={`${prefix}-contact-method`} value={value} checked={contactMethod === value} onChange={() => { setContactMethod(value); setErrors(current => ({ ...current, phone: '', telegramUsername: '' })) }} /><span>{value === 'phone' ? 'Телефон' : 'Telegram'}</span></label>)}</div></fieldset>
        {contactMethod === 'phone'
          ? <div className="checkout-field"><label htmlFor={`${prefix}-phone`}>Телефон</label><input id={`${prefix}-phone`} type="tel" inputMode="tel" value={phone} onChange={event => { setPhone(event.target.value); setErrors(current => ({ ...current, phone: '' })) }} maxLength={40} autoComplete="tel" placeholder="+7 999 123-45-67" required aria-invalid={!!errors.phone} aria-describedby={errors.phone ? `${prefix}-phone-error` : undefined} />{errors.phone && <span id={`${prefix}-phone-error`} className="checkout-field-error">{errors.phone}</span>}</div>
          : <div className="checkout-field"><label htmlFor={`${prefix}-telegram`}>Telegram @username</label><input id={`${prefix}-telegram`} type="text" inputMode="text" value={telegramUsername} onChange={event => { setTelegramUsername(event.target.value); setErrors(current => ({ ...current, telegramUsername: '' })) }} maxLength={33} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="@username" required aria-invalid={!!errors.telegramUsername} aria-describedby={errors.telegramUsername ? `${prefix}-telegram-error` : undefined} />{errors.telegramUsername && <span id={`${prefix}-telegram-error`} className="checkout-field-error">{errors.telegramUsername}</span>}</div>}
      </div>}
      {step === 1 && <>
        <fieldset className="checkout-methods"><legend className="sr-only">Способ получения</legend>
          <label className={method === 'delivery' ? 'selected' : ''}><input type="radio" name={`${prefix}-method`} value="delivery" checked={method === 'delivery'} onChange={() => setMethod('delivery')} /><Truck size={20} aria-hidden="true" /><span>Доставка по адресу<small>Бесплатно</small></span><Check size={17} aria-hidden="true" /></label>
          {pickupAvailable && <label className={method === 'pickup' ? 'selected' : ''}><input type="radio" name={`${prefix}-method`} value="pickup" checked={method === 'pickup'} onChange={() => setMethod('pickup')} /><MapPin size={20} aria-hidden="true" /><span>Самовывоз с примеркой<small>В пункте магазина</small></span><Check size={17} aria-hidden="true" /></label>}
        </fieldset>
        {method === 'delivery' ? <div className="checkout-field"><label htmlFor={`${prefix}-address`}>Адрес доставки</label><textarea id={`${prefix}-address`} rows={3} value={address} onChange={event => { setAddress(event.target.value); setErrors(current => ({ ...current, address: '' })) }} maxLength={300} autoComplete="street-address" placeholder="Город, улица, дом, квартира" required aria-invalid={!!errors.address} aria-describedby={errors.address ? `${prefix}-address-error` : undefined} />{errors.address && <span className="checkout-field-error" id={`${prefix}-address-error`}>{errors.address}</span>}</div> : <div className="checkout-card pickup-address"><MapPin size={19} aria-hidden="true" /><div><p data-localize={false}>{settings.pickupAddress}</p>{settings.pickupHours && <p className="checkout-hint" data-localize={false}>{settings.pickupHours}</p>}<p className="checkout-hint">Примерка в пункте магазина</p></div></div>}
        <div className="checkout-field"><label htmlFor={`${prefix}-comment`}>Комментарий <span>Необязательно</span></label><textarea id={`${prefix}-comment`} rows={2} maxLength={1000} value={comment} onChange={event => setComment(event.target.value)} placeholder="Подъезд, домофон или пожелания" /></div>
      </>}
      {step === 2 && <>
        <div className="checkout-card"><dl className="checkout-details"><div><dt>Имя</dt><dd data-localize={false}>{name.trim()}</dd></div><div><dt>Контакт</dt><dd data-localize={false}>{contactMethod === 'telegram' ? normalizeTelegramUsername(telegramUsername) : phone.trim()}</dd></div><div><dt>Получение</dt><dd>{method === 'pickup' ? 'Самовывоз с примеркой' : 'Доставка по адресу'}</dd></div><div><dt>{method === 'pickup' ? 'Точка' : 'Адрес'}</dt><dd data-localize={false}>{method === 'pickup' ? settings.pickupAddress : address.trim()}</dd></div>{method === 'pickup' && settings.pickupHours && <div><dt>Часы работы</dt><dd data-localize={false}>{settings.pickupHours}</dd></div>}{comment.trim() && <div><dt>Комментарий</dt><dd data-localize={false}>{comment.trim()}</dd></div>}</dl></div>
        <ul className="checkout-products" aria-label="Состав заказа">{activeCart.map(line => { const product = products.find(product => product.id === line.productId); return <li className="checkout-card" key={cartKey(line)}><div><h3><span data-localize={product ? false : undefined}>{product?.name ?? 'Товар из предыдущей попытки'}</span> × {line.quantity}</h3><p data-localize={false}>{line.size} · {line.color}</p></div>{product && !pendingInput && <strong>{formatPrice(toMinorUnits(product.price) * line.quantity / 100)}</strong>}</li> })}</ul>
        <div className="discount-code-preview"><div className="discount-code-form" aria-busy={quoting}>
          <label className="discount-code-label" htmlFor={`${prefix}-code`}>Дистрибьюторский код</label>
          <div className="discount-code-controls"><input id={`${prefix}-code`} maxLength={32} value={codeDraft} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} disabled={!codesAvailable} aria-invalid={!!codeError} aria-describedby={`${prefix}-code-hint${codeError ? ` ${prefix}-code-error` : ''}`} onChange={event => editCode(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void applyCode() } }} /><button type="button" disabled={quoting || !codesAvailable || !candidate} onClick={() => void applyCode()}>{quoting ? 'Проверка…' : 'Применить код'}</button></div>
          <p className="discount-code-hint" id={`${prefix}-code-hint`}>{demo ? 'В демо-режиме коды не применяются.' : !codesAvailable ? 'Для проверки кода откройте магазин в Telegram.' : 'Активация учитывается после оформления заказа.'}</p>
          {codeError && <p className="discount-code-error" id={`${prefix}-code-error`} role="alert">{codeError}</p>}
          {priceMismatch && <button className="discount-code-remove" type="button" onClick={() => void refreshPrices()}>Обновить цены</button>}
          {refreshingPrices && <p className="discount-code-hint" role="status">Обновляем цены…</p>}
          {quoting && <p className="discount-code-hint" role="status">Проверяем скидку…</p>}
            {currentQuoteDiscount?.source === 'loyalty' && currentQuoteDiscount.percent > 0 && <p className="discount-code-success" role="status">Скидка уровня {currentQuoteDiscount.percent}% применена автоматически: {currentQuoteDiscount.levelName}.</p>}
            {quote?.discount && <p className="discount-code-success" role="status">Код {quote.discount.code} применён. Скидка {quote.discount.percent}%.</p>}
            {(!currentQuoteDiscount || currentQuoteDiscount.percent === 0) && settings.loyaltyProgram.enabled && !candidate && quote && <p className="discount-code-hint" role="status">Скидка уровня не применяется.</p>}
            {settings.loyaltyProgram.enabled && !candidate && codeError && !quoting && <button className="discount-code-remove" type="button" onClick={() => setLoyaltyRetry(value => value + 1)}>Пересчитать скидку уровня</button>}
          {(codeDraft || distributorCode) && <button className="discount-code-remove" type="button" onClick={removeCode}>Убрать код</button>}
        </div></div>
        <div className="checkout-card checkout-costs">{(!pendingInput || quote?.total === pendingInput.expectedTotal) && <><div><span>Товары</span><span>{formatPrice(quote?.subtotal ?? subtotal)}</span></div>{currentQuoteDiscount && currentQuoteDiscount.percent > 0 && <div className="discount-cost"><span>Скидка {currentQuoteDiscount.percent}% — минус {formatPrice(quote!.discountAmount)} от цены{currentQuoteDiscount.source === 'loyalty' ? ` · уровень ${currentQuoteDiscount.levelName}` : ` · код ${currentQuoteDiscount.code}`}</span></div>}</>}<div><span>Доставка</span><strong>Бесплатно</strong></div></div>
      </>}
    </fieldset>
    {Object.values(errors).some(Boolean) && <p className="checkout-field-error" role="alert">Проверьте отмеченные поля.</p>}
    <PurchaseTerms />
    {sessionState === 'checking' && <p className="checkout-hint" role="status">Проверяем аккаунт…</p>}
    {sessionState === 'error' && <div className="checkout-error" role="alert"><p>{sessionError}</p><button type="button" className="checkout-back" onClick={() => setSessionVersion(value => value + 1)}>Повторить проверку</button></div>}
    {pendingInput && !busy && !resolution && <p className="checkout-hint" role="status">Результат предыдущей попытки не подтверждён. Повтор отправит прежние данные и сумму.</p>}
    {resolution && <p className="checkout-hint" role="status">Ответ получен. Не удалось завершить попытку на устройстве. Повторите завершение.</p>}
    {error && <p className="checkout-error" role="alert">{error}</p>}
    {step === 2 && demo && !error && <p className="checkout-hint">В демо-режиме заказы не оформляются.</p>}
    <div className={`checkout-submit${step === 2 ? ' checkout-card' : ''}`}>
      {step === 2 && <div><span>К оплате после примерки</span><strong>{formatPrice(total)}</strong></div>}
      <button type="submit" className="primary-button" disabled={busy || refreshingPrices || sessionState !== 'ready' || (step === 2 && !pendingInput && (quoting || (!!candidate && !quote) || (requiresLoyaltyQuote && !quote)))}>{busy ? <><LoaderCircle size={18} className="checkout-spinner" />Оформление…</> : resolution ? 'Завершить попытку' : step === 2 ? 'Оформить заказ' : <>{step === 0 ? 'Продолжить' : 'К обзору заказа'}<ArrowRight size={18} /></>}</button>
    </div>
    <button type="button" className="checkout-back" disabled={busy || refreshingPrices} onClick={() => { if (step) { setStep(step - 1); setError(''); setErrors({}) } else onBack() }}><ArrowLeft size={17} />Назад</button>
  </form>
}
