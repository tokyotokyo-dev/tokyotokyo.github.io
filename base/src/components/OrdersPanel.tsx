import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import { ApiError, fetchOrderPage, updateOrderStatus } from '../lib/api'
import type { Order } from '../data/orders'
import { orderContact } from '../data/orders'
import { formatPrice } from '../data/catalog'
import { effectiveDiscount } from '../data/discounts'
import { adminMutationSnapshot, beginAdminMutation, subscribeAdminMutations } from '../lib/adminMutationLifecycle'
import '../checkout.css'

type OrderStatus = 'new' | 'completed'
type StatusMutation = { scope: string; number: number; target: OrderStatus; state: 'pending' | 'error'; message?: string }
type StatusNotice = { scope: string; number: number; message: string }

const liveAuth = () => window.Telegram?.WebApp?.initData ?? ''
const statusAction = (target: OrderStatus) => target === 'completed' ? 'Подтвердить оплату' : 'Вернуть в новые'

export function OrdersPanel({
  admin = false,
  onSavingChange,
  onAccessDenied,
}: {
  admin?: boolean
  onSavingChange?: (saving: boolean) => void
  onAccessDenied?: () => void
}) {
  type History = { key: string; orders: Order[]; nextCursor?: number }
  type LoadKind = 'first' | 'refresh' | 'more'
  const [result, setResult] = useState<History | null>(null)
  const [pending, setPending] = useState<{ key: string; kind: LoadKind } | null>(null)
  const [failure, setFailure] = useState<{ key: string; kind: LoadKind; message: string } | null>(null)
  const [statusMutation, setStatusMutation] = useState<StatusMutation | null>(null)
  const [statusNotice, setStatusNotice] = useState<StatusNotice | null>(null)
  const [attempt, setAttempt] = useState(0)
  const mutations = useSyncExternalStore(subscribeAdminMutations, adminMutationSnapshot)
  const [, observeAuth] = useState(() => window.Telegram?.WebApp?.initData ?? '')
  const auth = window.Telegram?.WebApp?.initData ?? ''
  const key = JSON.stringify([admin, auth])
  const mounted = useRef(false)
  const mutationSequence = useRef(0)
  const mutationInFlight = useRef(false)
  const reportedBusyScope = useRef<string | null>(null)
  const scopeGeneration = useRef({ key, value: 0 })
  if (scopeGeneration.current.key !== key) {
    scopeGeneration.current = { key, value: scopeGeneration.current.value + 1 }
  }
  useEffect(() => {
    const sync = () => observeAuth(window.Telegram?.WebApp?.initData ?? '')
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (reportedBusyScope.current !== null) {
        reportedBusyScope.current = null
        onSavingChange?.(false)
      }
    }
  }, [onSavingChange])
  const latestKey = useRef(key)
  latestKey.current = key
  const history = result?.key === key ? result : null
  const historyRef = useRef(history)
  historyRef.current = history
  const generation = useRef(0)
  const inFlight = useRef<string | null>(null)
  const orders = history?.orders ?? []
  const loading = pending?.key === key ? pending.kind : null
  const error = failure?.key === key ? failure : null

  function reportSaving(scope: string, saving: boolean) {
    if (!admin || !onSavingChange) return
    if (saving) {
      if (reportedBusyScope.current === scope) return
      reportedBusyScope.current = scope
      onSavingChange(true)
    } else if (reportedBusyScope.current === scope) {
      reportedBusyScope.current = null
      onSavingChange(false)
    }
  }

  useEffect(() => () => {
    if (reportedBusyScope.current === key) {
      reportedBusyScope.current = null
      onSavingChange?.(false)
    }
  }, [key, onSavingChange])

  const load = useCallback(async (more: boolean) => {
    if (!auth || liveAuth() !== auth || (admin && mutations.pending > 0) || (more && inFlight.current === key)) return
    const previous = historyRef.current
    if (more && previous?.nextCursor === undefined) return
    const current = ++generation.current
    const revision = mutations.revision
    const kind: LoadKind = more ? 'more' : previous ? 'refresh' : 'first'
    inFlight.current = key
    setPending({ key, kind })
    setFailure(null)
    // A result is never displayed under another scope, even before this effect runs.
    setResult(value => value?.key === key ? value : null)
    const isCurrent = () => generation.current === current && latestKey.current === key
      && liveAuth() === auth && (!admin || (adminMutationSnapshot().pending === 0 && adminMutationSnapshot().revision === revision))
    try {
      const page = await fetchOrderPage(admin, more ? previous?.nextCursor : undefined, auth)
      if (!isCurrent()) return
      const merged = new Map((more ? previous?.orders ?? [] : []).map(order => [order.id, order]))
      page.orders.forEach(order => merged.set(order.id, order))
      setResult({ key, orders: [...merged.values()], nextCursor: page.nextCursor })
    } catch (cause) {
      if (!isCurrent()) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) setResult(null)
      setFailure({ key, kind, message: cause instanceof Error ? cause.message : 'Не удалось загрузить заказы.' })
    } finally {
      if (generation.current === current && latestKey.current === key) { inFlight.current = null; setPending(null) }
    }
  }, [admin, auth, key, mutations])

  useEffect(() => {
    void load(false)
    return () => { generation.current++; inFlight.current = null }
  }, [load, attempt])

  async function changeStatus(order: Order, target: OrderStatus) {
    const scope = key
    if (!admin || !auth || liveAuth() !== auth || mutationInFlight.current || mutations.pending > 0) return
    const sequence = ++mutationSequence.current
    const owner = scopeGeneration.current.value
    mutationInFlight.current = true
    setStatusNotice(null)
    setStatusMutation({ scope, number: order.number, target, state: 'pending' })
    const finishMutation = beginAdminMutation()
    reportSaving(scope, true)
    const isCurrent = () => mounted.current && latestKey.current === scope && liveAuth() === auth
      && mutationSequence.current === sequence && scopeGeneration.current.value === owner

    try {
      const updated = await updateOrderStatus(order.number, target, auth)
      if (isCurrent()) {
        setResult(current => current?.key === scope ? {
          ...current,
          orders: current.orders.map(item => item.id === updated.id ? updated : item),
        } : current)
        setStatusMutation(current => current?.scope === scope && current.number === order.number ? null : current)
        setStatusNotice({
          scope,
          number: order.number,
          message: target === 'completed'
            ? `Заказ № ${order.number} отмечен полученным и оплаченным после примерки.`
            : `Заказ № ${order.number} возвращён в новые и исключён из суммы покупок.`,
        })
      }
    } catch (cause) {
      if (isCurrent()) {
        if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
          setStatusMutation(current => current?.scope === scope && current.number === order.number ? null : current)
          setResult(null)
          onAccessDenied?.()
        } else {
          setStatusMutation({
            scope,
            number: order.number,
            target,
            state: 'error',
            message: cause instanceof Error ? cause.message : 'Не удалось изменить статус заказа. Повторите то же действие.',
          })
        }
      }
    } finally {
      finishMutation()
      if (mutationSequence.current === sequence) mutationInFlight.current = false
      reportSaving(scope, false)
      // If identity changed while the request was in flight, discard its local
      // pending state. The next read for that identity is the source of truth.
      if (mounted.current && !isCurrent()) setStatusMutation(current => current?.scope === scope && current.state === 'pending' ? null : current)
    }
  }

  return <section className="order-history" aria-label={admin ? 'Заказы магазина' : 'Мои заказы'} aria-busy={!!loading || (statusMutation?.scope === key && statusMutation.state === 'pending')}>
    <h2>{admin ? 'Заказы магазина' : 'Мои заказы'}</h2>
    {!auth ? <p className="checkout-hint">Откройте магазин в Telegram, чтобы увидеть заказы.</p> : <>
    {(loading || (!history && !error)) && <p className="checkout-hint" role="status">{loading === 'more' ? 'Загружаем ещё заказы…' : loading === 'refresh' ? 'Обновляем заказы…' : 'Загрузка заказов…'}</p>}
    {history && !orders.length && !loading && !error && <p className="checkout-hint">Нет заказов</p>}
    {!!orders.length && <ul className="order-history-list">{orders.map(order => {
      const discount = effectiveDiscount(order)
      const rowMutation = statusMutation?.scope === key && statusMutation.number === order.number ? statusMutation : null
      const rowNotice = statusNotice?.scope === key && statusNotice.number === order.number ? statusNotice.message : ''
      const target = rowMutation?.state === 'error' ? rowMutation.target : order.status === 'new' ? 'completed' : 'new'
      const actionLabel = statusAction(target)
      const busy = rowMutation?.state === 'pending' || mutations.pending > 0
      const orderTotal = order.total
      return <li key={order.id}>
      <div className="order-history-top"><h3>Заказ № {order.number}</h3>{!discount && <strong>{formatPrice(orderTotal)}</strong>}</div>
      <p className="order-history-date">{new Date(order.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <p className="order-history-status">{order.status === 'completed' ? 'Завершён · Получен и оплачен после примерки' : 'Ожидает примерки и подтверждения · Оплата после примерки'}</p>
      {discount && <><p className="order-history-address">Товары — {formatPrice(order.subtotal ?? order.items.reduce((sum, item) => sum + item.lineTotal, 0))}</p><p className="order-history-address discount-cost">Скидка {discount.percent}% — минус {formatPrice(order.discountAmount ?? 0)} от цены · {discount.source === 'loyalty' ? `уровень ${discount.levelName}` : `код ${discount.code}`}</p><p className="order-history-address">К оплате после примерки — {formatPrice(orderTotal)}</p></>}
      <p className="order-history-address">{order.fulfillment.method === 'pickup' ? 'Самовывоз' : 'Бесплатная доставка'} · <span data-localize={false}>{order.fulfillment.address}</span></p>
      <p className="order-history-address"><span data-localize={admin ? false : undefined}>{admin ? order.customer.name : 'Контакт'}</span> · {order.customer.telegramUsername
        ? <a className="order-contact-link" href={`https://t.me/${order.customer.telegramUsername.slice(1)}`} target="_blank" rel="noopener noreferrer">{order.customer.telegramUsername}</a>
        : <a className="order-contact-link" href={`tel:${orderContact(order.customer).replace(/[^+\d]/g, '')}`}>{orderContact(order.customer)}</a>}</p>
      <details><summary>Состав заказа</summary>{order.items.map((item, index) => <p key={index} data-localize={false}>{item.name} · {item.size} · {item.color} × {item.quantity} — {formatPrice(item.lineTotal)}</p>)}{order.comment && <p>Комментарий: <span data-localize={false}>{order.comment}</span></p>}</details>
      {admin && <div className="order-status-actions">
        <p className="order-status-consequence">{order.status === 'new'
          ? 'Подтверждайте только после получения заказа и оплаты после примерки.'
          : 'Возврат в новые исключит этот заказ из суммы покупок для уровня.'}</p>
        <button type="button" className="order-status-action" disabled={busy || !auth || liveAuth() !== auth}
          onClick={() => { void changeStatus(order, target) }}>
          {rowMutation?.state === 'pending' ? <><LoaderCircle size={16} className="checkout-spinner" aria-hidden="true" />{target === 'completed' ? 'Подтверждаем…' : 'Возвращаем…'}</>
            : rowMutation?.state === 'error' ? `Повторить: ${actionLabel}` : actionLabel}
        </button>
        {rowMutation?.state === 'error' && <p className="order-status-error" role="alert">{rowMutation.message} Повтор сохранит действие «{actionLabel}».</p>}
        {rowNotice && <p className="order-status-notice" role="status">{rowNotice}</p>}
      </div>}
    </li>})}</ul>}
    {error && <><p className="checkout-error" role="alert">{error.message}</p><div><button className="text-link" type="button" disabled={!!loading} onClick={() => error.kind === 'more' ? void load(true) : setAttempt(value => value + 1)}><RefreshCw size={15} />{error.kind === 'more' ? 'Повторить загрузку' : error.kind === 'refresh' ? 'Повторить обновление' : 'Повторить'}</button></div></>}
    {history?.nextCursor !== undefined && error?.kind !== 'more' && <div><button className="text-link" type="button" disabled={!!loading} onClick={() => void load(true)}>Показать ещё</button></div>}
    {history && <div><button className="text-link" type="button" disabled={!!loading} onClick={() => setAttempt(value => value + 1)}><RefreshCw size={15} />Обновить заказы</button></div>}
    </>}
  </section>
}
