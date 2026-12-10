import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ArrowLeft, ArrowUp, ArrowDown, Check, ChevronDown, ImagePlus, LoaderCircle, LockKeyhole, Package, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { formatPrice, MAX_PRODUCT_IMAGES, productImages } from '../data/catalog'
import type { Category, Product } from '../data/catalog'
import type { CategoryRename, StoreSettings } from '../data/settings'
import { ApiError, checkAdmin, deleteAdminProduct, fetchCatalog, fetchSettings, prepareAdminProductCreate, saveAdminProduct, saveSettings } from '../lib/api'
import type { AdminProductCreateRequest, AdminProductInput, AdminUser } from '../lib/api'
import { StoreSettingsEditor } from './StoreSettingsEditor'
import { OrdersPanel } from './OrdersPanel'
import { DistributorCodesAdmin } from './DistributorCodesAdmin'
import { AdministratorsAdmin } from './AdministratorsAdmin'
import { SizeGuideEditor } from './SizeGuideEditor'
import { readSizeGuideDraft, sizeGuideDraft } from '../lib/sizeGuide'
import type { SizeGuideDraft } from '../lib/sizeGuide'
import { adminMutationSnapshot, beginAdminMutation, subscribeAdminMutations } from '../lib/adminMutationLifecycle'
import '../admin.css'
import '../gallery.css'

type AdminPanelProps = {
  onClose: () => void
  onCatalogChanged: () => void | Promise<void>
}
type SessionState = 'checking' | 'ready' | 'locked' | 'error'
type CatalogState = 'loading' | 'ready' | 'error'

const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
const isDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403)

type PendingProductCreate = { ownerId: number; request: AdminProductCreateRequest; name: string; uncertain: boolean; promise: Promise<void> | null; error: string }
// A closed editor must retain the exact request and immutable File objects until its result is known.
// Scope this in-memory recovery to the server-verified administrator, never a product name.
const pendingProductCreates = new Map<number, PendingProductCreate>()
const currentAdminAuth = () => window.Telegram?.WebApp?.initData ?? ''
type VerifiedAdmin = { user: AdminUser; auth: string }

export function AdminPanel({ onClose, onCatalogChanged }: AdminPanelProps) {
  const [session, setSession] = useState<SessionState>('checking')
  const [user, setUser] = useState<AdminUser | null>(null)
  const [accessError, setAccessError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [authSnapshot, setAuthSnapshot] = useState(currentAdminAuth)
  const [products, setProducts] = useState<Product[]>([])
  const [catalogState, setCatalogState] = useState<CatalogState>('loading')
  const [catalogError, setCatalogError] = useState('')
  const [settings, setSettings] = useState<StoreSettings | null>(null)
  const [settingsState, setSettingsState] = useState<CatalogState>('loading')
  const [settingsError, setSettingsError] = useState('')
  const [section, setSection] = useState<'products' | 'settings' | 'orders' | 'codes' | 'administrators'>('products')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<{ product: Product | null } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [localBusy, setBusy] = useState(false)
  const mutations = useSyncExternalStore(subscribeAdminMutations, adminMutationSnapshot)
  const busy = localBusy || mutations.pending > 0
  const [createAttempt, setCreateAttempt] = useState<PendingProductCreate | null>(null)
  const mutationPending = useRef(false)
  const mounted = useRef(false)
  const verified = useRef<VerifiedAdmin | null>(null)
  const observedAuth = useRef(authSnapshot)
  const catalogGeneration = useRef(0)
  const settingsGeneration = useRef(0)
  const catalogRevision = useRef(-1)
  const settingsRevision = useRef(-1)
  const lastTrigger = useRef<HTMLButtonElement | null>(null)
  const catalogReady = catalogState === 'ready' && catalogRevision.current === mutations.revision
  const settingsReady = settingsState === 'ready' && settingsRevision.current === mutations.revision

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; verified.current = null; catalogGeneration.current++; settingsGeneration.current++ }
  }, [])

  const syncAuth = useCallback(() => {
    const auth = currentAdminAuth()
    if (observedAuth.current === auth) return
    observedAuth.current = auth
    verified.current = null
    catalogGeneration.current++
    settingsGeneration.current++
    setSession('checking')
    setEditor(null)
    setConfirmDelete(null)
    setCreateAttempt(null)
    setSection('products')
    setAuthSnapshot(auth)
  }, [])

  useEffect(() => {
    const interval = window.setInterval(syncAuth, 250)
    window.addEventListener('focus', syncAuth)
    document.addEventListener('visibilitychange', syncAuth)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', syncAuth); document.removeEventListener('visibilitychange', syncAuth) }
  }, [syncAuth])

  const isCurrentAdmin = useCallback((admin: VerifiedAdmin) => mounted.current
    && verified.current === admin && currentAdminAuth() === admin.auth, [])

  const reloadCatalog = useCallback(async () => {
    const admin = verified.current
    if (!admin || !isCurrentAdmin(admin)) return
    const generation = ++catalogGeneration.current
    const revision = adminMutationSnapshot().revision
    setCatalogState('loading')
    setCatalogError('')
    try {
      const catalog = await fetchCatalog()
      if (isCurrentAdmin(admin) && generation === catalogGeneration.current && revision === adminMutationSnapshot().revision) {
        catalogRevision.current = revision
        setProducts(catalog); setCatalogState('ready')
      }
    } catch (error) {
      if (isCurrentAdmin(admin) && generation === catalogGeneration.current && revision === adminMutationSnapshot().revision) {
        setCatalogError(errorMessage(error, 'Не удалось обновить товары.'))
        setCatalogState('error')
      }
    } finally {
      if (mounted.current && verified.current === admin && generation === catalogGeneration.current
        && revision === adminMutationSnapshot().revision && currentAdminAuth() !== admin.auth) {
        setCatalogError('Не удалось обновить товары. Повторите загрузку каталога.')
        setCatalogState('error')
      }
    }
  }, [isCurrentAdmin])

  const reloadSettings = useCallback(async () => {
    const admin = verified.current
    if (!admin || !isCurrentAdmin(admin)) return
    const generation = ++settingsGeneration.current
    const revision = adminMutationSnapshot().revision
    setSettingsState('loading')
    setSettingsError('')
    try {
      const nextSettings = await fetchSettings()
      if (isCurrentAdmin(admin) && generation === settingsGeneration.current && revision === adminMutationSnapshot().revision) {
        settingsRevision.current = revision
        setSettings(nextSettings); setSettingsState('ready')
      }
    } catch (error) {
      if (isCurrentAdmin(admin) && generation === settingsGeneration.current && revision === adminMutationSnapshot().revision) {
        setSettingsError(errorMessage(error, 'Не удалось обновить настройки магазина.'))
        setSettingsState('error')
      }
    } finally {
      if (mounted.current && verified.current === admin && generation === settingsGeneration.current
        && revision === adminMutationSnapshot().revision && currentAdminAuth() !== admin.auth) {
        setSettingsError('Не удалось обновить настройки магазина. Повторите загрузку.')
        setSettingsState('error')
      }
    }
  }, [isCurrentAdmin])

  useEffect(() => {
    let cancelled = false
    verified.current = null
    catalogGeneration.current++
    settingsGeneration.current++
    setSession('checking')
    setAccessError('')
    setUser(null)
    setEditor(null)
    setProducts([])
    setSettings(null)
    setSettingsState('loading')
    setSettingsError('')
    setCatalogState('loading')
    setCatalogError('')
    setActionError('')
    setNotice('')
    setCreateAttempt(null)
    setConfirmDelete(null)
    void (async () => {
      try {
        const admin = await checkAdmin(authSnapshot)
        if (cancelled || currentAdminAuth() !== authSnapshot) { syncAuth(); return }
        if (!admin) { setSession('locked'); return }
        verified.current = { user: admin, auth: authSnapshot }
        setUser(admin)
        setSession('ready')
        const pendingCreate = pendingProductCreates.get(admin.id)
        if (pendingCreate) setCreateAttempt(pendingCreate)
      } catch (error) {
        if (!cancelled && currentAdminAuth() === authSnapshot) {
          setAccessError(errorMessage(error, 'Не удалось проверить доступ.'))
          setSession('error')
        }
      }
    })()
    return () => { cancelled = true }
  }, [attempt, authSnapshot, syncAuth])

  useEffect(() => {
    const admin = verified.current
    if (session !== 'ready' || !admin || !isCurrentAdmin(admin)) return
    const pending = pendingProductCreates.get(admin.user.id)
    setCreateAttempt(pending ? { ...pending } : null)
    if (mutations.pending > 0) {
      catalogGeneration.current++
      settingsGeneration.current++
      setCatalogState('loading')
      setSettingsState('loading')
      return
    }
    void reloadCatalog()
    void reloadSettings()
  }, [session, mutations, isCurrentAdmin, reloadCatalog, reloadSettings])

  const lockAccess = useCallback(() => {
    verified.current = null
    catalogGeneration.current++
    settingsGeneration.current++
    setSession('locked')
    setUser(null)
    setProducts([])
    setSettings(null)
    setEditor(null)
    setConfirmDelete(null)
    setNotice('')
    setActionError('')
    setCreateAttempt(null)
  }, [])

  function submissionAdmin(): VerifiedAdmin {
    const admin = verified.current
    if (!admin || !isCurrentAdmin(admin)) {
      syncAuth()
      throw new ApiError('Авторизация изменилась. Повторите проверку доступа администратора.')
    }
    return admin
  }

  function requireCurrentReads() {
    const revision = adminMutationSnapshot().revision
    if (catalogState !== 'ready' || settingsState !== 'ready' || catalogRevision.current !== revision || settingsRevision.current !== revision) {
      throw new ApiError('Дождитесь обновления товаров и настроек магазина.')
    }
  }

  async function refreshEverywhere() {
    const admin = verified.current
    await Promise.all([
      reloadCatalog(),
      reloadSettings(),
      Promise.resolve().then(onCatalogChanged).catch(error => {
        if (admin && isCurrentAdmin(admin)) setActionError(`Изменения сохранены, но витрина не обновилась. ${errorMessage(error, 'Повторите обновление.')}`)
      }),
    ])
  }

  async function saveProduct(product: AdminProductInput, images?: File[]) {
    const admin = submissionAdmin()
    if (mutationPending.current || adminMutationSnapshot().pending > 0) throw new ApiError('Дождитесь завершения сохранения и обновления каталога.')
    requireCurrentReads()
    let attempt = !product.id ? pendingProductCreates.get(admin.user.id) : undefined
    if (attempt?.promise) return attempt.promise
    if (!product.id && !attempt) {
      attempt = { ownerId: admin.user.id, request: prepareAdminProductCreate(product, images), name: product.name, uncertain: false, promise: null, error: '' }
      pendingProductCreates.set(admin.user.id, attempt)
    }
    if (attempt) setCreateAttempt(attempt)
    mutationPending.current = true
    const finishMutation = beginAdminMutation()
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const request = saveAdminProduct(product, images, attempt?.request, admin.auth)
      if (attempt) attempt.promise = request
      await request
      if (attempt) pendingProductCreates.delete(attempt.ownerId)
      if (isCurrentAdmin(admin)) {
        if (attempt) setCreateAttempt(null)
        setEditor(null)
        setNotice(`Товар «${product.name}» сохранён.`)
      }
      await Promise.resolve().then(onCatalogChanged).catch(error => {
        if (isCurrentAdmin(admin)) setActionError(`Изменения сохранены, но витрина не обновилась. ${errorMessage(error, 'Повторите обновление.')}`)
      })
      if (isCurrentAdmin(admin)) requestAnimationFrame(() => isCurrentAdmin(admin) && lastTrigger.current?.isConnected && lastTrigger.current.focus())
    } catch (error) {
      if (attempt) {
        const confirmedRejection = !attempt.uncertain && error instanceof ApiError && error.status >= 400 && error.status < 500
        if (confirmedRejection) {
          pendingProductCreates.delete(attempt.ownerId)
          if (isCurrentAdmin(admin)) setCreateAttempt(null)
        } else {
          attempt.uncertain = true
          attempt.error = errorMessage(error, 'Сохранение товара не подтверждено. Повторите попытку.')
          if (isCurrentAdmin(admin)) setCreateAttempt({ ...attempt, promise: null })
        }
      }
      if (isCurrentAdmin(admin) && isDenied(error)) lockAccess()
      syncAuth()
      throw error
    } finally {
      if (attempt) attempt.promise = null
      mutationPending.current = false
      finishMutation()
      if (mounted.current) setBusy(false)
    }
  }

  async function removeProduct(product: Product) {
    let admin: VerifiedAdmin
    try { admin = submissionAdmin() } catch { return }
    if (mutationPending.current || adminMutationSnapshot().pending > 0) return
    try { requireCurrentReads() } catch { return }
    mutationPending.current = true
    const finishMutation = beginAdminMutation()
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      await deleteAdminProduct(product.id, admin.auth)
      if (isCurrentAdmin(admin)) {
        setConfirmDelete(null)
        setNotice(`Товар «${product.name}» удалён.`)
      }
      await Promise.resolve().then(onCatalogChanged).catch(error => {
        if (isCurrentAdmin(admin)) setActionError(`Изменения сохранены, но витрина не обновилась. ${errorMessage(error, 'Повторите обновление.')}`)
      })
    } catch (error) {
      if (!isCurrentAdmin(admin)) { syncAuth(); return }
      if (isDenied(error)) lockAccess()
      else setActionError(errorMessage(error, 'Не удалось удалить товар. Повторите попытку.'))
    } finally {
      mutationPending.current = false
      finishMutation()
      if (mounted.current) setBusy(false)
    }
  }

  async function saveStoreSettings(nextSettings: StoreSettings, categoryRenames: CategoryRename[], requestId: string): Promise<StoreSettings> {
    const admin = submissionAdmin()
    if (mutationPending.current || adminMutationSnapshot().pending > 0) throw new ApiError('Дождитесь завершения сохранения и обновления каталога.')
    requireCurrentReads()
    mutationPending.current = true
    const finishMutation = beginAdminMutation()
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const saved = await saveSettings(nextSettings, categoryRenames, requestId, admin.auth)
      if (isCurrentAdmin(admin)) {
        setSettings(saved)
        setNotice('Настройки магазина сохранены.')
      }
      await Promise.resolve().then(onCatalogChanged).catch(error => {
        if (isCurrentAdmin(admin)) setActionError(`Изменения сохранены, но витрина не обновилась. ${errorMessage(error, 'Повторите обновление.')}`)
      })
      return saved
    } catch (error) {
      if (isCurrentAdmin(admin) && isDenied(error)) lockAccess()
      syncAuth()
      throw error
    } finally {
      mutationPending.current = false
      finishMutation()
      if (mounted.current) setBusy(false)
    }
  }

  function openEditor(product: Product | null, trigger: HTMLButtonElement) {
    try { submissionAdmin() } catch { return }
    if (adminMutationSnapshot().pending > 0 || catalogState !== 'ready' || settingsState !== 'ready') return
    try { requireCurrentReads() } catch { return }
    if (!product && createAttempt) return
    lastTrigger.current = trigger
    setEditor({ product })
    setConfirmDelete(null)
    setActionError('')
    setNotice('')
  }

  function closeEditor() {
    setEditor(null)
    requestAnimationFrame(() => lastTrigger.current?.isConnected && lastTrigger.current.focus())
  }

  return <section className="admin-panel" aria-labelledby="admin-heading">
    <button className="admin-back" type="button" onClick={onClose} disabled={busy}>
      <ArrowLeft size={17} aria-hidden="true" />В профиль
    </button>
    <header className="admin-header">
      <div>
        <h1 id="admin-heading">Управление магазином</h1>
      </div>
      {session === 'ready' && user && <span className="admin-session"><ShieldCheck size={16} aria-hidden="true" />{user.firstName || 'Администратор'}</span>}
    </header>

    {session === 'checking' && <div className="admin-state" role="status" aria-live="polite">
      <LoaderCircle className="admin-spinner" size={26} aria-hidden="true" />
      <h2>Проверка доступа</h2>
    </div>}

    {session === 'locked' && <div className="admin-state">
      <LockKeyhole size={28} aria-hidden="true" />
      <h2>Доступ ограничен</h2>
      <p>Откройте магазин в Telegram с аккаунта администратора. Если доступ уже выдан, повторите проверку.</p>
      <button type="button" className="admin-button" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={16} aria-hidden="true" />Проверить доступ</button>
    </div>}

    {session === 'error' && <div className="admin-state">
      <LockKeyhole size={28} aria-hidden="true" /><h2>Не удалось проверить доступ</h2>
      <p className="admin-error-copy" role="alert">{accessError}</p>
      <button type="button" className="admin-button" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={16} aria-hidden="true" />Повторить проверку</button>
    </div>}

    {session === 'ready' && <>
      {!editor && <nav className="admin-sections" aria-label="Разделы управления">
        <button type="button" aria-pressed={section === 'products'} disabled={busy} onClick={() => { setSection('products'); setConfirmDelete(null) }}>Товары</button>
        <button type="button" aria-pressed={section === 'orders'} disabled={busy} onClick={() => { setSection('orders'); setConfirmDelete(null) }}>Заказы</button>
        <button type="button" aria-pressed={section === 'codes'} disabled={busy} onClick={() => { setSection('codes'); setConfirmDelete(null) }}>Коды</button>
        <button type="button" aria-pressed={section === 'settings'} disabled={busy} onClick={() => { setSection('settings'); setConfirmDelete(null) }}>Настройки магазина</button>
        <button type="button" className="admin-section-access" aria-pressed={section === 'administrators'} disabled={busy} onClick={() => { setSection('administrators'); setConfirmDelete(null) }}>Администраторы</button>
      </nav>}
      {notice && <div className="admin-notice" role="status"><Check size={18} aria-hidden="true" /><p>{notice}</p><button type="button" className="admin-icon-button" aria-label="Закрыть сообщение" onClick={() => setNotice('')}><X size={17} /></button></div>}
      {actionError && <div className="admin-error-banner" role="alert"><p>{actionError}</p><button type="button" className="admin-button admin-button-small" disabled={busy} onClick={() => { setActionError(''); void refreshEverywhere() }}><RefreshCw size={15} aria-hidden="true" />Обновить</button></div>}
      {settingsError && <div className="admin-error-banner" role="alert"><p>{settingsError}</p><button type="button" className="admin-button admin-button-small" disabled={busy} onClick={() => { void reloadSettings() }}>Повторить загрузку настроек</button></div>}
      {catalogError && (editor || section === 'settings') && <div className="admin-error-banner" role="alert"><p>{catalogError}</p><button type="button" className="admin-button" disabled={busy || catalogState === 'loading'} onClick={() => { void reloadCatalog() }}>Повторить загрузку каталога</button></div>}
      {createAttempt && !editor && <section className="admin-state" aria-label="Неподтверждённое сохранение товара">
        <h2>Сохранение товара</h2><p>{createAttempt.name}</p><p>Фотографий: {createAttempt.request.files.length}</p>
        {createAttempt.promise ? <p role="status">Сохраняем товар…</p> : <><p className="admin-error-copy" role="alert">{createAttempt.error || 'Результат сохранения не подтверждён.'}</p><p>Повтор отправит те же данные и фотографии.</p></>}
        <button type="button" className="admin-button admin-button-primary" disabled={busy || !!createAttempt.promise || !catalogReady || !settingsReady} onClick={() => { void saveProduct(JSON.parse(createAttempt.request.productJson) as AdminProductInput, [...createAttempt.request.files]).catch(() => {}) }}>Повторить сохранение</button>
      </section>}
      {section === 'administrators' && !editor && user ? <AdministratorsAdmin key={authSnapshot} expectedAuth={authSnapshot} currentUserId={user.id} onAccessDenied={lockAccess} onSavingChange={setBusy} /> : section === 'codes' && !editor ? <DistributorCodesAdmin onAccessDenied={lockAccess} onSavingChange={setBusy} /> : section === 'orders' && !editor ? <OrdersPanel admin onSavingChange={setBusy} onAccessDenied={lockAccess} /> : section === 'settings' && !editor ? <>
        {settingsState === 'loading' && <p className="admin-loading" role="status"><LoaderCircle size={17} className="admin-spinner" aria-hidden="true" />Загружаем настройки магазина…</p>}
        {settings && <StoreSettingsEditor settings={settings} saving={busy || !settingsReady || !catalogReady} onSave={saveStoreSettings} onCancel={() => setSection('products')} />}
      </> : editor && settings ? <ProductEditor
        key={editor.product?.id ?? 'new'}
        product={editor.product}
        productCategories={settings.categories}
        saving={busy}
        readState={catalogReady && settingsReady ? undefined : catalogState === 'error' || settingsState === 'error' ? 'error' : 'loading'}
        createRequest={editor.product ? undefined : createAttempt?.request}
        onSave={saveProduct}
        onCancel={closeEditor}
      /> : <>
        <div className="admin-toolbar">
          <div className="admin-list-title"><h2>Товары</h2>{catalogState === 'ready' && <span>{products.length}</span>}</div>
          <div className="admin-toolbar-actions">
            <button type="button" className="admin-icon-button admin-refresh" aria-label="Обновить каталог" disabled={busy || catalogState === 'loading'} onClick={() => { void refreshEverywhere() }}><RefreshCw size={18} className={catalogState === 'loading' ? 'admin-spinner' : undefined} /></button>
            <button type="button" className="admin-button admin-button-primary" disabled={busy || !catalogReady || !settingsReady || !!createAttempt} onClick={event => openEditor(null, event.currentTarget)}><Plus size={18} aria-hidden="true" />Добавить товар</button>
          </div>
        </div>
        {catalogError && <div className="admin-error-banner" role="alert"><div><p>{catalogError}</p>{products.length > 0 && <p className="admin-muted">Ниже показана последняя загруженная версия.</p>}</div><button type="button" className="admin-button admin-button-small" disabled={busy} onClick={() => { void refreshEverywhere() }}>Повторить</button></div>}
        {catalogState === 'loading' && <p className="admin-loading" role="status"><LoaderCircle size={17} className="admin-spinner" aria-hidden="true" />Обновляем каталог…</p>}
        {settingsState === 'loading' && <p className="admin-loading" role="status"><LoaderCircle size={17} className="admin-spinner" aria-hidden="true" />Загружаем категории…</p>}
        {catalogState === 'ready' && products.length === 0 && <div className="admin-state admin-empty">
          <Package size={32} aria-hidden="true" /><h2>Пока нет товаров</h2>
          <button type="button" className="admin-button" disabled={busy || !catalogReady || !settingsReady || !!createAttempt} onClick={event => openEditor(null, event.currentTarget)}><Plus size={17} aria-hidden="true" />Добавить товар</button>
        </div>}
        {products.length > 0 && <ul className="admin-product-list" aria-label="Товары магазина" aria-busy={catalogState === 'loading'}>
          {products.map(product => <li className="admin-product-row" key={product.id}>
            <ProductImage src={localImage(productImages(product)[0] ?? '')} name={product.name} />
            <div className="admin-product-info"><h3 data-localize={false}>{product.name}</h3><p data-localize={false}>{product.category}</p><div className="admin-product-price"><strong>{formatPrice(product.price)}</strong>{product.oldPrice !== undefined && <del>{formatPrice(product.oldPrice)}</del>}</div></div>
            <div className="admin-row-actions">
              <button type="button" className="admin-icon-button" aria-label={`Редактировать «${product.name}»`} disabled={busy || !catalogReady || !settingsReady} onClick={event => openEditor(product, event.currentTarget)}><Pencil size={18} /></button>
              <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить «${product.name}»`} aria-expanded={confirmDelete === product.id} disabled={busy || !catalogReady} onClick={() => { setConfirmDelete(product.id); setActionError(''); setNotice('') }}><Trash2 size={18} /></button>
            </div>
            {confirmDelete === product.id && <div className="admin-delete-confirm" role="group" aria-label={`Подтверждение удаления «${product.name}»`}>
              <div><p>Удалить «<span data-localize={false}>{product.name}</span>»?</p><span>Товар исчезнет из каталога. Это действие нельзя отменить.</span></div>
              <div className="admin-confirm-actions"><button type="button" autoFocus className="admin-button admin-button-small" disabled={busy} onClick={() => setConfirmDelete(null)}>Оставить</button><button type="button" className="admin-button admin-button-danger admin-button-small" disabled={busy} onClick={() => { void removeProduct(product) }}>{busy ? <LoaderCircle size={15} className="admin-spinner" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}{busy ? 'Удаляем…' : 'Удалить товар'}</button></div>
            </div>}
          </li>)}
        </ul>}
      </>}
    </>}
  </section>
}

function localImage(src: string): string {
  if (src.startsWith('data:image/webp;base64,')) return src
  // Product uploads are served by this app; never substitute external photography.
  return src.startsWith('/') && !src.startsWith('//') && !src.includes('\\') ? src : ''
}

function ProductImage({ src, name, preview = false }: { src: string; name: string; preview?: boolean }) {
  const [failedSource, setFailedSource] = useState('')
  return <div className={`admin-product-image${preview ? ' admin-product-preview' : ''}`}>
    {src && failedSource !== src
      ? <img src={src} alt={preview ? `Фото: ${name || 'новый товар'}` : ''} loading={preview ? 'eager' : 'lazy'} onError={() => setFailedSource(src)} />
      : <div className="admin-image-placeholder"><ImagePlus size={preview ? 30 : 23} strokeWidth={1.4} aria-hidden="true" /><span>{src ? 'Фото недоступно' : 'Без фото'}</span></div>}
  </div>
}

type ColorDraft = { key: number; name: string; hex: string }
type PhotoDraft = { key: number; src: string; file?: File }
type Draft = {
  name: string
  subtitle: string
  category: Category
  price: string
  oldPrice: string
  tag: string
  sizes: string
  composition: string
  description: string
  isNew: boolean
}
type FormField = 'name' | 'category' | 'price' | 'oldPrice' | 'sizes' | 'colors' | 'image' | 'sizeGuide'
type FieldErrors = Partial<Record<FormField, string>>
const MAX_IMAGE_SIZE = 8 * 1024 * 1024
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function formatSizes(sizes: string[]) {
  return sizes.map(size => /[,"\\\u0000-\u001f]/.test(size) ? JSON.stringify(size) : size).join(', ')
}

function splitSizes(value: string): string[] | null {
  const sizes: string[] = []
  let remaining = value.trim()
  while (remaining) {
    let size: string
    if (remaining.startsWith('"')) {
      const quoted = /^"(?:[^"\\]|\\.)*"/.exec(remaining)
      if (!quoted) return null
      try { size = (JSON.parse(quoted[0]) as string).trim() } catch { return null }
      remaining = remaining.slice(quoted[0].length).trimStart()
      if (remaining && !remaining.startsWith(',')) return null
    } else {
      const comma = remaining.indexOf(',')
      const end = comma < 0 ? remaining.length : comma
      size = remaining.slice(0, end).trim()
      remaining = remaining.slice(end)
    }
    if (size) sizes.push(size)
    remaining = remaining.replace(/^,/, '').trimStart()
  }
  return [...new Set(sizes)]
}

function parsePrice(value: string, original?: number): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.')
  // API prices can have sub-kopeck precision. An unrelated edit must preserve
  // the original number exactly; newly entered prices still use whole kopecks.
  if (original !== undefined && normalized === String(original)
    && Number.isFinite(original) && original >= 0 && original <= 1_000_000_000) return original
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null
  const number = Number(normalized)
  return Number.isFinite(number) && number >= 0 && number <= 1_000_000_000 ? number : null
}

function ProductEditor({ product, productCategories, saving, readState, createRequest, onSave, onCancel }: {
  product: Product | null
  productCategories: string[]
  saving: boolean
  readState?: 'loading' | 'error'
  createRequest?: AdminProductCreateRequest
  onSave: (product: AdminProductInput, images?: File[]) => Promise<void>
  onCancel: () => void
}) {
  const prefix = useId()
  const [draft, setDraft] = useState<Draft>(() => ({
    name: product?.name ?? '', subtitle: product?.subtitle ?? '', category: product?.category ?? productCategories[0] ?? '',
    price: product ? String(product.price) : '', oldPrice: product?.oldPrice !== undefined ? String(product.oldPrice) : '',
    tag: product?.tag ?? '', sizes: formatSizes(product?.sizes ?? []), composition: product?.composition ?? '',
    description: product?.description ?? '', isNew: product?.isNew ?? false,
  }))
  const [colors, setColors] = useState<ColorDraft[]>(() => product?.colors.length
    ? product.colors.map((color, key) => ({ key, name: color.name, hex: color.hex }))
    : [{ key: 0, name: '', hex: '#252525' }])
  const nextColorKey = useRef(colors.length)
  const [unavailableSizes, setUnavailableSizes] = useState<string[]>(product?.unavailableSizes ?? [])
  const [guideDraft, setGuideDraft] = useState<SizeGuideDraft | null>(() => product?.sizeGuide ? sizeGuideDraft(product.sizeGuide) : null)
  const [photos, setPhotos] = useState<PhotoDraft[]>(() => product ? productImages(product).map((src, key) => ({ src, key })) : [])
  const nextPhotoKey = useRef(photos.length)
  const previewUrls = useRef(new Set<string>())
  const [imageError, setImageError] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  // Preserve the exact API array until the size field changes, including labels
  // containing commas or escaped characters used by availability and size guides.
  const parsedSizes = product && draft.sizes === formatSizes(product.sizes) ? product.sizes : splitSizes(draft.sizes)
  const sizes = parsedSizes ?? []

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
    titleRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  useEffect(() => {
    const urls = previewUrls.current
    return () => { urls.forEach(url => URL.revokeObjectURL(url)); urls.clear() }
  }, [])

  function update<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [field]: value }))
    if (field in errors) setErrors(current => ({ ...current, [field]: undefined }))
    if (field === 'sizes') setErrors(current => ({ ...current, sizeGuide: undefined }))
  }

  function selectImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (!selected.length) return
    setErrors(current => ({ ...current, image: undefined }))
    if (photos.length + selected.length > MAX_PRODUCT_IMAGES) {
      setImageError('У товара может быть до 10 фотографий. Удалите лишние или выберите меньше файлов.')
      return
    }
    if (selected.some(file => !IMAGE_TYPES.has(file.type))) {
      setImageError('Выберите фотографию в формате JPEG, PNG или WebP.')
      return
    }
    if (selected.some(file => file.size === 0 || file.size > MAX_IMAGE_SIZE)) {
      setImageError(selected.some(file => file.size === 0) ? 'Файл пустой. Выберите другую фотографию.' : 'Фотография больше 8 МБ. Выберите файл меньшего размера.')
      return
    }
    setImageError('')
    const additions = selected.map(file => {
      const src = URL.createObjectURL(file)
      previewUrls.current.add(src)
      return { key: nextPhotoKey.current++, src, file }
    })
    setPhotos(current => [...current, ...additions])
  }

  function movePhoto(key: number, position: number) {
    setPhotos(current => {
      const photo = current.find(item => item.key === key)
      if (!photo) return current
      const reordered = current.filter(item => item.key !== key)
      reordered.splice(position, 0, photo)
      return reordered
    })
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLButtonElement>(`[data-photo-key="${key}"] [data-photo-action="cover"]`)?.focus({ preventScroll: true }))
  }

  function removePhoto(photo: PhotoDraft, index: number) {
    if (photo.file) { URL.revokeObjectURL(photo.src); previewUrls.current.delete(photo.src) }
    const next = photos.filter(item => item.key !== photo.key)
    setPhotos(next)
    setImageError('')
    setErrors(current => ({ ...current, image: undefined }))
    requestAnimationFrame(() => {
      const nextPhoto = next[Math.min(index, next.length - 1)]
      if (nextPhoto) formRef.current?.querySelector<HTMLButtonElement>(`[data-photo-key="${nextPhoto.key}"] [data-photo-action="cover"]`)?.focus({ preventScroll: true })
      else imageInput.current?.focus({ preventScroll: true })
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || readState) return
    if (createRequest) {
      setSaveError('')
      try { await onSave(JSON.parse(createRequest.productJson) as AdminProductInput, [...createRequest.files]) }
      catch (error) { if (formRef.current) setSaveError(errorMessage(error, 'Не удалось подтвердить сохранение товара. Повторите попытку.')) }
      return
    }
    const nextErrors: FieldErrors = {}
    const price = parsePrice(draft.price, product?.price)
    const oldPrice = draft.oldPrice.trim() ? parsePrice(draft.oldPrice, product?.oldPrice) : undefined
    if (!draft.name.trim()) nextErrors.name = 'Укажите название товара.'
    if (!productCategories.some(category => category === draft.category)) nextErrors.category = 'Выберите категорию товара.'
    if (price === null) nextErrors.price = 'Укажите цену от 0 до 1 000 000 000 ₽, с точностью до копеек.'
    if (oldPrice === null) nextErrors.oldPrice = 'Укажите прежнюю цену от 0 до 1 000 000 000 ₽, с точностью до копеек, или оставьте поле пустым.'
    else if (oldPrice !== undefined && price !== null && oldPrice <= price) nextErrors.oldPrice = 'Прежняя цена должна быть выше текущей.'
    if (parsedSizes === null) nextErrors.sizes = 'Проверьте кавычки размеров. Например: "40,5", 41.'
    else if (sizes.length === 0) nextErrors.sizes = 'Укажите хотя бы один размер. Например: S, M, L.'
    else if (sizes.length > 40 || sizes.some(size => size.length > 30)) nextErrors.sizes = 'Укажите до 40 размеров, не длиннее 30 символов каждый.'
    if (!colors.length || colors.some(color => !color.name.trim() || !/^#[0-9a-f]{6}$/i.test(color.hex))) nextErrors.colors = 'Для каждого цвета укажите название и код вида #252525.'
    else if (new Set(colors.map(color => color.name.trim().toLocaleLowerCase('ru'))).size !== colors.length) nextErrors.colors = 'Названия цветов должны различаться.'
    if (imageError) nextErrors.image = imageError
    const guideResult = guideDraft ? readSizeGuideDraft(guideDraft, sizes) : undefined
    if (guideResult?.error) nextErrors.sizeGuide = guideResult.error
    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length || price === null || oldPrice === null) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    const retained = photos.filter(photo => !photo.file)
    const uploaded = photos.filter(photo => photo.file)
    const payload: AdminProductInput = {
      ...(product ? { id: product.id } : {}),
      name: draft.name.trim(),
      subtitle: draft.subtitle.trim(),
      category: draft.category,
      price,
      ...(oldPrice !== undefined ? { oldPrice } : {}),
      ...(draft.tag.trim() ? { tag: draft.tag.trim() } : {}),
      sizes,
      ...(guideResult?.value ? { sizeGuide: guideResult.value } : {}),
      unavailableSizes: sizes.filter(size => unavailableSizes.includes(size)),
      colors: colors.map(color => ({ name: color.name.trim(), hex: color.hex.toLowerCase() })),
      composition: draft.composition.trim(),
      description: draft.description.trim(),
      isNew: draft.isNew,
      images: retained.map(photo => photo.src),
      imageOrder: photos.map(photo => photo.file
        ? `upload:${uploaded.findIndex(item => item.key === photo.key)}` as const
        : `existing:${retained.findIndex(item => item.key === photo.key)}` as const),
    }
    try { await onSave(payload, uploaded.flatMap(photo => photo.file ? [photo.file] : [])) } catch (error) {
      if (formRef.current) setSaveError(errorMessage(error, 'Не удалось сохранить товар. Проверьте данные и повторите попытку.'))
    }
  }

  const inputId = (field: string) => `${prefix}-${field}`
  const errorId = (field: FormField) => errors[field] ? inputId(`${field}-error`) : undefined
  const fieldError = (field: FormField) => errors[field] && <span className="admin-field-error" id={inputId(`${field}-error`)}>{errors[field]}</span>

  return <form className="admin-editor" ref={formRef} onSubmit={submit} noValidate aria-labelledby={inputId('title')} aria-busy={saving || readState === 'loading'}>
    <div className="admin-editor-heading"><h2 id={inputId('title')} ref={titleRef} tabIndex={-1}>{product ? 'Редактирование товара' : 'Новый товар'}</h2><button type="button" className="admin-back" disabled={saving} onClick={onCancel}><ArrowLeft size={16} aria-hidden="true" />К товарам</button></div>
    <p className="admin-form-note">Название, категория, цена, размеры и цвета обязательны.</p>
    {saveError && <div className="admin-error-banner" role="alert"><p>{saveError}</p></div>}
    {createRequest && !saving && <p className="admin-form-note">Результат сохранения не подтверждён. Повтор отправит те же данные и фотографии.</p>}
    {Object.values(errors).some(Boolean) && <p className="admin-field-error admin-validation-summary" role="alert">Проверьте отмеченные поля. Изменения ещё не сохранены.</p>}
    <fieldset className="admin-editor-fields" disabled={saving || !!createRequest}>
      <div className="admin-editor-layout">
        <aside className="admin-photo-section admin-gallery-section" aria-labelledby={inputId('photo-heading')}>
          <h3 id={inputId('photo-heading')}>Фотографии <span className="admin-gallery-count">{photos.length} / {MAX_PRODUCT_IMAGES}</span></h3>
          <ProductImage src={photos[0]?.file ? photos[0].src : localImage(photos[0]?.src ?? '')} name={draft.name} preview />
          <label className={`admin-button admin-upload-control${photos.length >= MAX_PRODUCT_IMAGES ? ' admin-gallery-full' : ''}`} htmlFor={inputId('image')}><Upload size={17} aria-hidden="true" />{photos.length ? 'Добавить фото' : 'Загрузить фото'}<input className="admin-file-input" id={inputId('image')} ref={imageInput} type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={saving || photos.length >= MAX_PRODUCT_IMAGES} onChange={selectImages} aria-label="Фотографии товара" aria-invalid={!!imageError || !!errors.image} aria-describedby={`${inputId('image-hint')}${imageError ? ` ${inputId('image-error')}` : ''}`} /></label>
          <p className="admin-field-hint" id={inputId('image-hint')}>До 10 фото · JPEG, PNG или WebP · до 8 МБ каждое. Первое — обложка.</p>
          {imageError && <><p className="admin-field-error" id={inputId('image-error')} role="alert">{imageError}</p><button type="button" className="admin-text-button" onClick={() => { setImageError(''); setErrors(current => ({ ...current, image: undefined })) }}><X size={15} aria-hidden="true" />Сбросить выбор</button></>}
          {photos.length > 0 && <ol className="admin-gallery-list" aria-label="Фотографии товара">
            {photos.map((photo, index) => <li className="admin-gallery-item" key={photo.key} data-photo-key={photo.key}>
              <ProductImage src={photo.file ? photo.src : localImage(photo.src)} name={draft.name} />
              <div className="admin-gallery-item-content">
                <span className="admin-gallery-photo-label">Фото {index + 1}{photo.file && <span> · новое</span>}</span>
                {photo.file && <span className="admin-gallery-file-name" title={photo.file.name}>{photo.file.name}</span>}
                <button type="button" className="admin-gallery-cover" data-photo-action="cover" aria-label={`Сделать фото ${index + 1} обложкой`} aria-pressed={index === 0} onClick={() => movePhoto(photo.key, 0)}>{index === 0 && <Check size={14} aria-hidden="true" />}{index === 0 ? 'Обложка' : 'На обложку'}</button>
              </div>
              <div className="admin-gallery-actions">
                <button type="button" className="admin-icon-button" disabled={index === 0} aria-label={`Переместить фото ${index + 1} раньше`} onClick={() => movePhoto(photo.key, index - 1)}><ArrowUp size={16} aria-hidden="true" /></button>
                <button type="button" className="admin-icon-button" disabled={index === photos.length - 1} aria-label={`Переместить фото ${index + 1} позже`} onClick={() => movePhoto(photo.key, index + 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                <button type="button" className="admin-icon-button admin-delete-trigger" aria-label={`Удалить фото ${index + 1}`} onClick={() => removePhoto(photo, index)}><Trash2 size={16} aria-hidden="true" /></button>
              </div>
            </li>)}
          </ol>}
        </aside>
        <div className="admin-details-section">
          <h3>О товаре</h3>
          <div className="admin-field"><label htmlFor={inputId('name')}>Название <span aria-hidden="true">*</span></label><input id={inputId('name')} name="name" value={draft.name} onChange={event => update('name', event.target.value)} maxLength={120} required autoComplete="off" placeholder="Например, Худи Everyday" aria-invalid={!!errors.name} aria-describedby={errorId('name')} />{fieldError('name')}</div>
          <div className="admin-field"><label htmlFor={inputId('category')}>Категория <span aria-hidden="true">*</span></label><div className="admin-select-wrap"><select id={inputId('category')} name="category" value={draft.category} required onChange={event => update('category', event.target.value as Category)} aria-invalid={!!errors.category} aria-describedby={errorId('category')}>{!productCategories.includes(draft.category) && <option value={draft.category} data-localize={draft.category ? false : undefined} disabled>{draft.category || 'Выберите категорию'}</option>}{productCategories.map(category => <option key={category} value={category} data-localize={false}>{category}</option>)}</select><ChevronDown size={16} aria-hidden="true" /></div>{fieldError('category')}</div>
          <div className="admin-field-pair">
            <div className="admin-field"><label htmlFor={inputId('price')}>Цена, ₽ <span aria-hidden="true">*</span></label><input id={inputId('price')} name="price" inputMode="decimal" value={draft.price} onChange={event => update('price', event.target.value)} required autoComplete="off" placeholder="4 990" maxLength={16} aria-invalid={!!errors.price} aria-describedby={errorId('price')} />{fieldError('price')}</div>
            <div className="admin-field"><label htmlFor={inputId('oldPrice')}>Прежняя цена, ₽</label><input id={inputId('oldPrice')} name="oldPrice" inputMode="decimal" value={draft.oldPrice} onChange={event => update('oldPrice', event.target.value)} autoComplete="off" placeholder="Необязательно" maxLength={16} aria-invalid={!!errors.oldPrice} aria-describedby={errorId('oldPrice')} />{fieldError('oldPrice')}</div>
          </div>
          <div className="admin-field"><label htmlFor={inputId('subtitle')}>Короткая подпись</label><input id={inputId('subtitle')} value={draft.subtitle} onChange={event => update('subtitle', event.target.value)} maxLength={240} placeholder="Свободный крой · Чёрный" /></div>
          <div className="admin-field"><label htmlFor={inputId('description')}>Описание</label><textarea id={inputId('description')} value={draft.description} onChange={event => update('description', event.target.value)} rows={4} maxLength={6000} placeholder="Посадка, детали и особенности вещи" /></div>
          <div className="admin-field"><label htmlFor={inputId('composition')}>Состав</label><textarea id={inputId('composition')} value={draft.composition} onChange={event => update('composition', event.target.value)} rows={2} maxLength={2000} placeholder="Например, 100% хлопок" /></div>
          <section className="admin-form-section" aria-labelledby={inputId('sizes-heading')}>
            <h3 id={inputId('sizes-heading')}>Размеры и наличие</h3>
            <div className="admin-field"><label htmlFor={inputId('sizes')}>Размеры через запятую <span aria-hidden="true">*</span></label><input id={inputId('sizes')} name="sizes" value={draft.sizes} onChange={event => update('sizes', event.target.value)} required maxLength={7360} placeholder="XS, S, M, L, XL" aria-invalid={!!errors.sizes} aria-describedby={errorId('sizes') ?? inputId('sizes-hint')} />{fieldError('sizes')}<span className="admin-field-hint" id={inputId('sizes-hint')}>Размер с запятой укажите в кавычках: "40,5", 41. Отметьте размеры в наличии.</span></div>
            {sizes.length > 0 && <div className="admin-size-availability" aria-label="Размеры в наличии">{sizes.slice(0, 40).map(size => <label key={size} className={`admin-size-choice${unavailableSizes.includes(size) ? ' admin-size-unavailable' : ''}`}><input type="checkbox" checked={!unavailableSizes.includes(size)} onChange={event => setUnavailableSizes(current => event.target.checked ? current.filter(item => item !== size) : [...current, size])} /><span>{size}</span>{!unavailableSizes.includes(size) && <Check size={13} aria-hidden="true" />}</label>)}</div>}
          </section>
          <SizeGuideEditor id={inputId('size-guide')} draft={guideDraft} sizes={sizes.slice(0, 40)} error={errors.sizeGuide} onChange={next => { setGuideDraft(next); setErrors(current => ({ ...current, sizeGuide: undefined })) }} />
          <section className="admin-form-section" aria-labelledby={inputId('colors-heading')}>
            <div className="admin-section-heading"><h3 id={inputId('colors-heading')}>Цвета <span aria-hidden="true">*</span></h3><button type="button" className="admin-text-button" disabled={colors.length >= 12} onClick={() => { const key = nextColorKey.current++; setColors(current => [...current, { key, name: '', hex: '#252525' }]); setErrors(current => ({ ...current, colors: undefined })) }}><Plus size={15} aria-hidden="true" />Добавить цвет</button></div>
            <div className="admin-color-list">{colors.map((color, index) => <div className="admin-color-row" key={color.key}>
              <label className="admin-swatch" htmlFor={inputId(`color-picker-${color.key}`)}><input id={inputId(`color-picker-${color.key}`)} type="color" value={/^#[0-9a-f]{6}$/i.test(color.hex) ? color.hex : '#252525'} onChange={event => { const hex = event.target.value; setColors(current => current.map(item => item.key === color.key ? { ...item, hex } : item)); setErrors(current => ({ ...current, colors: undefined })) }} aria-label={`Выбрать оттенок цвета ${index + 1}`} /></label>
              <div className="admin-color-name"><label className="admin-sr-only" htmlFor={inputId(`color-name-${color.key}`)}>Название цвета {index + 1}</label><input id={inputId(`color-name-${color.key}`)} value={color.name} maxLength={60} placeholder="Название цвета" required onChange={event => { const name = event.target.value; setColors(current => current.map(item => item.key === color.key ? { ...item, name } : item)); setErrors(current => ({ ...current, colors: undefined })) }} aria-invalid={!!errors.colors} aria-describedby={errorId('colors')} /></div>
              <div className="admin-color-hex"><label className="admin-sr-only" htmlFor={inputId(`color-hex-${color.key}`)}>Код цвета {index + 1}</label><input id={inputId(`color-hex-${color.key}`)} value={color.hex} maxLength={7} spellCheck={false} placeholder="#252525" onChange={event => { const hex = event.target.value; setColors(current => current.map(item => item.key === color.key ? { ...item, hex } : item)); setErrors(current => ({ ...current, colors: undefined })) }} aria-invalid={!!errors.colors} aria-describedby={errorId('colors')} /></div>
              <button type="button" className="admin-icon-button" disabled={colors.length === 1} aria-label={`Удалить цвет ${color.name || index + 1}`} onClick={() => { setColors(current => current.filter(item => item.key !== color.key)); setErrors(current => ({ ...current, colors: undefined })) }}><X size={17} /></button>
            </div>)}</div>
            {fieldError('colors')}
          </section>
          <section className="admin-form-section" aria-labelledby={inputId('display-heading')}><h3 id={inputId('display-heading')}>В каталоге</h3><div className="admin-field"><label htmlFor={inputId('tag')}>Метка на карточке</label><input id={inputId('tag')} value={draft.tag} onChange={event => update('tag', event.target.value)} maxLength={40} placeholder="Например, Новинка" /></div><label className="admin-checkbox"><input type="checkbox" checked={draft.isNew} onChange={event => update('isNew', event.target.checked)} /><span>Показывать в новинках</span></label></section>
        </div>
      </div>
    </fieldset>
    <div className="admin-form-footer"><div><button type="button" className="admin-button" onClick={onCancel} disabled={saving}>Отмена</button><button type="submit" className="admin-button admin-button-primary" disabled={saving || !!readState}>{saving || readState === 'loading' ? <LoaderCircle className="admin-spinner" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}{saving ? 'Сохранение…' : readState === 'loading' ? 'Обновление…' : createRequest ? 'Повторить сохранение' : 'Сохранить товар'}</button></div></div>
  </form>
}
