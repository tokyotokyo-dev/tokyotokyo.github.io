import { ArrowRight, BookOpen, ChevronDown, ChevronRight, Heart, MessageCircle, Settings2, Truck } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { telegram } from '../lib/telegram'
import { formatPrice } from '../data/catalog'
import type { LoyaltyProgram } from '../data/settings'
import { ApiError, fetchLoyaltySummary } from '../lib/api'
import type { LoyaltySummary } from '../lib/api'
import '../account.css'
import { OrdersPanel } from './OrdersPanel'
import { DistributorCodeProfile } from './DistributorCodeProfile'
import { ReferralProfile } from './ReferralProfile'

export type StoreProfileProps = {
  onNavigate: (view: 'catalog' | 'favorites' | 'cart' | 'chat') => void
  onInfo: (type: 'delivery' | 'support' | 'about') => void
  isAdmin: boolean
  adminAccess: 'checking' | 'ready' | 'denied' | 'error'
  onRetryAdmin: () => void
  onAdmin: () => void
  distributorCode: string
  onDistributorCodeChange: (code: string) => boolean
  demo: boolean
  loyaltyProgram: LoyaltyProgram
}

export function StoreProfile({ onNavigate, onInfo, isAdmin, adminAccess, onRetryAdmin, onAdmin, distributorCode, onDistributorCodeChange, demo, loyaltyProgram }: StoreProfileProps) {
  const name = telegram()?.initDataUnsafe?.user?.first_name
  const firstName = typeof name === 'string' ? name.trim().slice(0, 60) : ''
  const titleId = useId()
  const benefitsId = useId()
  const levelId = useId()
  const extrasId = useId()
  const [auth, setAuth] = useState(() => telegram()?.initData ?? '')
  const [loyaltyResult, setLoyaltyResult] = useState<{ scope: string; summary: LoyaltySummary } | null>(null)
  const [loyaltyState, setLoyaltyState] = useState<'idle' | 'loading' | 'error' | 'denied'>('idle')
  const [loyaltyAttempt, setLoyaltyAttempt] = useState(0)
  const authGeneration = useRef(0)
  const scope = JSON.stringify([auth, demo, loyaltyProgram])
  const loyalty = loyaltyResult?.scope === scope && auth === (telegram()?.initData ?? '') ? loyaltyResult.summary : null

  useEffect(() => {
    let observed = telegram()?.initData ?? ''
    const sync = () => {
      const next = telegram()?.initData ?? ''
      if (next === observed) return
      observed = next
      authGeneration.current++
      setLoyaltyResult(null); setLoyaltyState('idle'); setAuth(next)
    }
    const interval = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])

  useEffect(() => {
    let cancelled = false
    const generation = authGeneration.current
    setLoyaltyResult(null)
    if (!loyaltyProgram.enabled || demo || !auth) { setLoyaltyState('idle'); return }
    setLoyaltyState('loading')
    void fetchLoyaltySummary(auth).then(summary => {
      if (cancelled || generation !== authGeneration.current || auth !== (telegram()?.initData ?? '')) return
      setLoyaltyResult({ scope, summary }); setLoyaltyState('idle')
    }).catch(error => {
      if (cancelled || generation !== authGeneration.current || auth !== (telegram()?.initData ?? '')) return
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) { setLoyaltyState('denied'); return }
      setLoyaltyState('error')
    })
    return () => { cancelled = true }
  }, [scope, loyaltyAttempt])

  const currentLevel = loyalty?.level
  const nextLevel = loyalty?.nextLevel
  const levelStart = currentLevel?.minimumSpend ?? 0
  const progress = nextLevel && loyalty
    ? Math.max(0, Math.min(100, ((loyalty.spent - levelStart) / Math.max(.01, nextLevel.minimumSpend - levelStart)) * 100))
    : currentLevel ? 100 : 0
  const loyaltyLabel = !loyaltyProgram.enabled ? 'Программа выключена' : demo || !auth ? 'Недоступно'
    : loyaltyState === 'loading' ? 'Загрузка…' : loyaltyState === 'error' ? 'Не удалось загрузить'
      : loyaltyState === 'denied' ? 'Нужен вход в Telegram' : loyalty ? currentLevel?.name ?? 'Начальный' : '—'

  return <section className="account-page account-profile" aria-labelledby={titleId}>
    <header className="account-page-header">
      <div><h1 id={titleId}>Профиль</h1>{firstName && <p className="account-subtitle" data-localize={false}>{firstName}</p>}</div>
      <button type="button" className="account-secondary-link account-favorites-link" onClick={() => onNavigate('favorites')}><Heart size={16} strokeWidth={1.6} aria-hidden="true" /><span>Избранное</span></button>
    </header>

    <div className="account-profile-overview">
      <section className="account-panel account-benefits" aria-labelledby={benefitsId}>
        <div className="account-panel-heading"><h2 id={benefitsId}>Бонусы и скидки</h2><span className="account-soft-label" data-localize={currentLevel && loyaltyLabel === currentLevel.name ? false : undefined}>{loyaltyLabel}</span></div>
        <dl className="account-benefit-stats">
          <div className="account-loyalty-stat"><dt>Уровень</dt><dd data-localize={currentLevel ? false : undefined}>{loyalty ? currentLevel?.name ?? 'Начальный' : '—'}</dd></div>
          <div><dt>Скидка уровня</dt><dd>{currentLevel ? `${currentLevel.discountPercent}%` : '—'}</dd></div>
        </dl>
        <details className="account-disclosure account-benefit-details"><summary><span>Условия программы</span><ChevronDown size={16} strokeWidth={1.7} aria-hidden="true" /></summary>
          {!loyaltyProgram.enabled ? <p>Программа уровней выключена.</p> : <><p>В сумму покупок входят завершённые и оплаченные заказы. Скидка уровня применяется автоматически, если она выше скидки дистрибьюторского кода. При равном проценте применяется уровень.</p><ul className="account-loyalty-rules">{loyaltyProgram.levels.map(level => <li key={level.id}><span data-localize={false}>{level.name}</span> — от {formatPrice(level.minimumSpend)} · скидка {level.discountPercent}%</li>)}</ul></>}
        </details>
      </section>

      <section className="account-panel account-level" aria-labelledby={levelId}>
        <div className="account-panel-heading"><h2 id={levelId}>Уровень</h2><span className="account-soft-label" data-localize={currentLevel && loyaltyLabel === currentLevel.name ? false : undefined}>{loyaltyLabel}</span></div>
        <dl className="account-purchase-total"><div><dt>Сумма завершённых покупок</dt><dd>{loyalty ? formatPrice(loyalty.spent) : '—'}</dd></div></dl>
        {loyaltyProgram.enabled && loyalty && nextLevel && <p className="account-level-next">До уровня «<span data-localize={false}>{nextLevel.name}</span>» — {formatPrice(loyalty.remaining)}</p>}
        {loyaltyProgram.enabled && !nextLevel && currentLevel && <p className="account-level-next">Достигнут максимальный уровень.</p>}
        {loyaltyProgram.enabled && (loyaltyState === 'error' || loyaltyState === 'denied') && <><p className="checkout-hint">{loyaltyState === 'denied' ? 'Откройте магазин заново в Telegram.' : 'Не удалось загрузить уровень и сумму покупок.'}</p><button type="button" className="account-secondary-link" onClick={() => setLoyaltyAttempt(value => value + 1)}>Повторить загрузку уровня</button></>}
        {loyaltyProgram.enabled && loyalty && nextLevel && <div className="account-level-track" role="progressbar" aria-label={`Прогресс до уровня ${nextLevel.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>}
      </section>
    </div>

    <div className="account-profile-body">
      <section className="account-panel account-orders">
        <OrdersPanel />
        <button type="button" className="account-secondary-link account-cart-link" onClick={() => onNavigate('cart')}>Корзина<ChevronRight size={15} aria-hidden="true" /></button>
      </section>

      <section className="account-profile-extras" aria-labelledby={extrasId}>
        <div className="account-section-heading"><h2 id={extrasId}>Дополнительно</h2></div>
        <div className="account-disclosure-list account-profile-features">
          <ReferralProfile demo={demo} />
          <DistributorCodeProfile code={distributorCode} demo={demo} onChange={onDistributorCodeChange} />
        </div>
        <div className="account-profile-links">
          <button type="button" className="account-action-row" onClick={() => onInfo('about')}><BookOpen size={19} strokeWidth={1.6} aria-hidden="true" /><span>О магазине</span><ChevronRight size={17} strokeWidth={1.7} aria-hidden="true" /></button>
          <button type="button" className="account-action-row" onClick={() => onInfo('delivery')}><Truck size={19} strokeWidth={1.6} aria-hidden="true" /><span>Доставка и возврат</span><ChevronRight size={17} strokeWidth={1.7} aria-hidden="true" /></button>
          <button type="button" className="account-action-row" onClick={() => onNavigate('chat')}><MessageCircle size={19} strokeWidth={1.6} aria-hidden="true" /><span>Чат с магазином</span><ChevronRight size={17} strokeWidth={1.7} aria-hidden="true" /></button>
          {isAdmin && <button type="button" className="account-action-row account-admin-link" onClick={onAdmin}><Settings2 size={19} strokeWidth={1.6} aria-hidden="true" /><span>Управление магазином</span><ChevronRight size={17} strokeWidth={1.7} aria-hidden="true" /></button>}
          {adminAccess === 'error' && <div><p className="account-error" role="alert">Не удалось проверить доступ к управлению.</p><button type="button" className="account-secondary-link" onClick={onRetryAdmin}>Повторить проверку доступа</button></div>}
          {adminAccess === 'checking' && <p className="checkout-hint" role="status">Проверяем доступ…</p>}
        </div>
        <button type="button" className="account-secondary-link account-support-link" onClick={() => onInfo('support')}>Поддержка<ArrowRight size={14} aria-hidden="true" /></button>
      </section>
    </div>
  </section>
}
