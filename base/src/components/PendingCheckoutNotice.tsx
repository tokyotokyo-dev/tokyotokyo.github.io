import { useEffect, useRef, useState } from 'react'
import { fetchBuyerSession } from '../lib/api'
import { readPendingCheckout } from '../lib/checkoutStorage'

export function PendingCheckoutNotice({ revision, onOpen }: { revision: string; onOpen: () => void }) {
  const [auth, setAuth] = useState(() => window.Telegram?.WebApp?.initData ?? '')
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState<{ auth: string; state: 'checking' | 'pending' | 'error' } | null>(null)
  const observedAuth = useRef(auth)
  const generation = useRef(0)
  useEffect(() => {
    const sync = () => {
      const current = window.Telegram?.WebApp?.initData ?? ''
      if (current === observedAuth.current) return
      observedAuth.current = current; generation.current += 1
      setNotice(null); setAuth(current)
    }
    sync()
    const timer = window.setInterval(sync, 500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])
  useEffect(() => {
    setNotice(null)
    if (!auth) return
    const current = ++generation.current
    try {
      // This cheap presence check exposes no stored contact before server verification.
      if (!Object.keys(sessionStorage).some(key => key.startsWith('forma:checkout:'))) return
    } catch { /* An unreadable presence check is uncertainty, not proof that no attempt exists. */ }
    let cancelled = false
    const isCurrent = () => !cancelled && current === generation.current && window.Telegram?.WebApp?.initData === auth
    setNotice({ auth, state: 'checking' })
    void fetchBuyerSession().then(user => {
      if (!isCurrent()) return
      let present = false
      try { present = !!readPendingCheckout(user.id) } catch {
        // Only the verified buyer's key is inspected; corrupt own data still has a recovery path.
        try { present = sessionStorage.getItem(`forma:checkout:${user.id}`) !== null } catch {
          if (isCurrent()) setNotice({ auth, state: 'error' })
          return
        }
      }
      if (isCurrent()) setNotice(present ? { auth, state: 'pending' } : null)
    }).catch(() => { if (isCurrent()) setNotice({ auth, state: 'error' }) })
    return () => { cancelled = true }
  }, [auth, revision, version])
  if (!notice || notice.auth !== (window.Telegram?.WebApp?.initData ?? '')) return null
  return <div className="store-notice" role={notice.state === 'error' ? 'alert' : 'status'} aria-busy={notice.state === 'checking'}>
    <p>{notice.state === 'pending' ? 'Результат предыдущей попытки оформления не подтверждён.' : notice.state === 'error' ? 'Не удалось проверить предыдущую попытку оформления.' : 'Проверяем предыдущую попытку…'}</p>
    {notice.state === 'pending' ? <button type="button" onClick={onOpen}>Проверить предыдущий заказ</button>
      : <button type="button" disabled={notice.state === 'checking'} onClick={() => setVersion(value => value + 1)}>{notice.state === 'checking' ? 'Проверка…' : 'Повторить проверку'}</button>}
  </div>
}
