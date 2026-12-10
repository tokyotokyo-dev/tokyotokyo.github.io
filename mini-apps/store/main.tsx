/** @jsxImportSource ../shared/localized */
import { createRoot } from 'react-dom/client'
import { Preferences, t, useLocale } from '../shared/preferences'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronDown } from '../shared/icons'
import { storeVariants } from '../variants.mjs'
import { DEFAULT_PREVIEW_NAME, MAX_PREVIEW_NAME, normalizePreviewName } from '../shared/portfolio'
import '@fontsource-variable/manrope'
import './style.css'

const nameKey = 'portfolio:preview-name'
const styleKey = 'portfolio:store-style'
function stored(key: string) { try { const value = localStorage.getItem(key); return key === nameKey && value === 'Placeholder' ? DEFAULT_PREVIEW_NAME : value } catch { return null } }
function selection(useSaved = true) {
  const query = new URLSearchParams(location.search)
  const requested = query.get('style') ?? (useSaved ? stored(styleKey) : null)
  return {
    style: storeVariants.find(variant => variant.id === requested)?.id ?? 'graphite',
    name: normalizePreviewName(query.get('name') ?? (useSaved ? stored(nameKey) : null) ?? DEFAULT_PREVIEW_NAME),
  }
}

function StoreShowcase() {
  const locale = useLocale()
  const [current, setCurrent] = useState(() => selection())
  const [draft, setDraft] = useState(current.name)
  const [notice, setNotice] = useState('')
  const [mode, setMode] = useState<'admin' | 'customer'>(() => new URLSearchParams(location.search).get('mode') === 'customer' ? 'customer' : 'admin')
  const frame = useRef<HTMLIFrameElement>(null)
  const options = useRef<HTMLDetailsElement>(null)
  const [source, setSource] = useState(() => `/mini-apps/store/view/?${new URLSearchParams({ mode, style: current.style, name: current.name })}`)
  const send = () => {
    frame.current?.contentWindow?.postMessage({ type: 'portfolio-preview-style', style: current.style }, location.origin)
    frame.current?.contentWindow?.postMessage({ type: 'portfolio-preview-name', name: current.name }, location.origin)
  }
  useEffect(() => {
    send()
    document.title = `${current.name}: ${t('Дизайны магазина')}`
    const url = new URL(location.href)
    url.searchParams.set('style', current.style)
    if (current.name === DEFAULT_PREVIEW_NAME) url.searchParams.delete('name')
    else url.searchParams.set('name', current.name)
    history.replaceState(null, '', url)
    try { localStorage.setItem(nameKey, current.name); localStorage.setItem(styleKey, current.style) } catch { /* URL remains shareable without storage. */ }
  }, [current, locale])
  useEffect(() => {
    const colors = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== 'portfolio-preview-colors') return
      const properties: Record<string, string> = { ground: 'ground', surface: 'surface', ink: 'text', muted: 'muted', line: 'line' }
      for (const [key, property] of Object.entries(properties)) {
        const value = event.data.colors?.[key]
        if (typeof value === 'string' && CSS.supports('color', value)) document.documentElement.style.setProperty(`--portfolio-${property}`, value)
      }
    }
    window.addEventListener('message', colors)
    return () => window.removeEventListener('message', colors)
  }, [])
  useEffect(() => {
    const pop = () => {
      const next = selection(false), nextMode = new URLSearchParams(location.search).get('mode') === 'customer' ? 'customer' : 'admin'
      setCurrent(next); setDraft(next.name)
      setMode(previous => {
        if (previous !== nextMode) setSource(`/mini-apps/store/view/?${new URLSearchParams({ mode: nextMode, style: next.style, name: next.name })}`)
        return nextMode
      })
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useEffect(() => {
    const close = () => options.current?.removeAttribute('open')
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !options.current?.contains(event.target)) close()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && options.current?.open) {
        options.current.open = false
        options.current.querySelector('summary')?.focus()
      }
    }
    const currentFrame = frame.current
    let shopDocument: Document | null = null
    const detachShop = () => {
      shopDocument?.removeEventListener('pointerdown', close)
      shopDocument?.removeEventListener('keydown', escape)
    }
    const attachShop = () => {
      detachShop()
      shopDocument = currentFrame?.contentDocument ?? null
      shopDocument?.addEventListener('pointerdown', close)
      shopDocument?.addEventListener('keydown', escape)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    currentFrame?.addEventListener('load', attachShop)
    attachShop()
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
      currentFrame?.removeEventListener('load', attachShop)
      detachShop()
    }
  }, [])
  function update(next: typeof current, push = false) {
    const url = new URL(location.href)
    url.searchParams.set('style', next.style)
    if (next.name === DEFAULT_PREVIEW_NAME) url.searchParams.delete('name')
    else url.searchParams.set('name', next.name)
    if (push) history.pushState(null, '', url)
    else history.replaceState(null, '', url)
    setCurrent(next)
  }
  function applyName(value: string) {
    const name = normalizePreviewName(value)
    setDraft(name)
    update({ ...current, name })
    setNotice(name === DEFAULT_PREVIEW_NAME ? 'Название сброшено' : `Название: ${name}`)
  }
  function chooseMode(next: 'admin' | 'customer') {
    if (mode === next) return
    setMode(next)
    const url = new URL(location.href)
    if (next === 'admin') url.searchParams.delete('mode')
    else url.searchParams.set('mode', next)
    history.pushState(null, '', url)
    setSource(`/mini-apps/store/view/?${new URLSearchParams({ mode: next, style: current.style, name: current.name })}`)
  }
  return <div className="store-showcase">
    <a className="portfolio-skip-link" href="#store-live">К магазину</a>
    <header className="store-toolbar">
      <div className="store-heading"><a href="/" aria-label="Вернуться в Mini-apps"><ArrowLeft size={18} /><span>Mini-apps</span></a><h1>Магазин</h1><Preferences theme={false} /></div>
      <div className="store-preview-info"><nav aria-label="Режим магазина"><button aria-pressed={mode === 'admin'} onClick={() => chooseMode('admin')}>Админка</button><button aria-pressed={mode === 'customer'} onClick={() => chooseMode('customer')}>Покупатель</button></nav></div>
      <details className="store-options" ref={options}><summary aria-label={`Дизайн: ${storeVariants.find(variant => variant.id === current.style)?.name}`}><span>Дизайн</span><span data-localize={false}>{storeVariants.find(variant => variant.id === current.style)?.name}</span><ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="store-settings">
        <div className="store-style"><label htmlFor="store-style">Дизайн</label><select id="store-style" value={current.style} onChange={event => { update({ ...current, style: event.target.value }, true); setNotice(`Дизайн: ${storeVariants.find(variant => variant.id === event.target.value)?.name}`) }}>
          {storeVariants.map(variant => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
        </select></div>
        <form className="store-name" onSubmit={event => { event.preventDefault(); applyName(draft) }}>
          <label htmlFor="preview-name">Название магазина</label>
          <div><input id="preview-name" value={draft} maxLength={MAX_PREVIEW_NAME} autoComplete="off" enterKeyHint="done" onChange={event => setDraft(event.target.value)} /><button type="submit">Применить</button><button className="store-reset" type="button" onClick={() => applyName(DEFAULT_PREVIEW_NAME)}>Сбросить</button></div>
        </form>
        <p className="store-local-note">Демо · данные сохраняются в этом браузере</p>
      </div>
      </details>
      <span className="store-sr-only" role="status">{notice}</span>
    </header>
    <main id="store-live" className="store-live" tabIndex={-1} aria-label="Рабочий магазин"><iframe ref={frame} src={source} title="Магазин: каталог, корзина, связь и профиль" width="1440" height="844" onLoad={send} /></main>
  </div>
}

createRoot(document.getElementById('root')!).render(<StoreShowcase />)
