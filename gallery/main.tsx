import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Preferences, t, useLocale, useAppearance } from '../mini-apps/shared/preferences'
import { ArrowLeft, Pause, Play } from '../mini-apps/shared/icons'
import { galleryProjects, variantUrl } from '../mini-apps/variants.mjs'
import { robloxScripts } from './roblox-data'
import { RobloxSection } from './roblox'
import { OtherProjects } from './other-projects'
import { TelegramBots } from './telegram-bots'
import '@fontsource-variable/manrope'
import './style.css'

const experienceDescriptions: Record<string, string> = {
  core: 'Кликер с дронами и прокачкой',
  sand: 'Песок, жидкости и цепные реакции',
  lofi: 'Секвенсор, генерация битов и WAV',
  glitch: 'RGB, VHS и обработка фотографий',
  turntable: 'Две деки, скретч и сведение',
  pixels: 'Пиксельный редактор со слоями',
  drive: 'Парковка задним ходом и дрифт',
  lock: 'Четыре замка и тактильные подсказки',
  maze: 'Генератор лабиринтов со светом и метками',
  engine: 'Сборка двигателя, тюнинг и стенд',
}

const sceneDescriptions: Record<string, { ru: string; en: string }> = {
  aquarium: {
    ru: 'Модели и текстуры из Blender. Логика сцены и рендер на Three.js/WebGL. Стая, кормление и ночной свет.',
    en: 'Models and textures from Blender. Scene logic and rendering with Three.js/WebGL. Shoal, feeding and night lighting.',
  },
  terrarium: {
    ru: 'Ручное моделирование и подготовка текстур в Blender. Логика сцены и рендер на Three.js/WebGL. Геккон, кормление и опрыскивание.',
    en: 'Hand modeling and texturing in Blender. Scene logic and rendering with Three.js/WebGL. Gecko, feeding and misting.',
  },
}

const aboutStack = 'TypeScript, React, Three.js (WebGL / R3F), Python (FastAPI, Django / DRF, aiogram), PostgreSQL, Redis, Docker, Linux (VPS), Lua/Luau (Roblox Studio), Blender (glTF/GLB), WebSockets / TCP / UDP.'
const aboutWork = [
  'Interactive 3D Telegram Mini Apps & full-stack web apps',
  'Custom TG bots of any complexity (admin panels, broadcasts, integrations)',
  'Web scrapers & data parsers (YouTube, social media, websites)',
  'REST APIs, CRM systems & email automation (SMTP/IMAP)',
  'Real-time multiplayer networking, Lua scripts & game-ready 3D assets',
  'Full-cycle deployment: from database architecture to Docker containers & docs',
]
const projectStacks: Record<string, string> = {
  engine: 'TypeScript, React, Canvas 2D, Web Audio API, AudioWorklet',
  terrarium: 'TypeScript, React, Three.js, WebGL, Blender (glTF/GLB)',
  store: 'TypeScript, React, Express, SQLite',
  lock: 'TypeScript, React, Web Audio API',
  pixels: 'TypeScript, React, Canvas 2D',
  lofi: 'TypeScript, React, Web Audio API',
  glitch: 'TypeScript, React, Canvas 2D, Web Workers',
  aquarium: 'TypeScript, React, Three.js, WebGL, Blender (glTF/GLB)',
  turntable: 'TypeScript, React, Web Audio API, AudioWorklet',
  maze: 'TypeScript, React, Canvas 2D, Web Audio API',
}

function screenshot(name: string, width: number, height: number | Record<'ru' | 'en', number>, ru: string, en: string) {
  return {
    ru: { file: `${name}-ru.webp`, label: ru, width, height: typeof height === 'number' ? height : height.ru },
    en: { file: `${name}-en.webp`, label: en, width, height: typeof height === 'number' ? height : height.en },
  }
}

const coreProducts = [
  {
    id: 'saint-quests',
    name: 'Saint Quests',
    summary: {
      ru: 'Сценарии для квестов Discord, прогресс по профилям и учёт наград.',
      en: 'Run Discord quest scenarios and track progress and rewards by profile.',
    },
    description: {
      ru: 'Saint Quests запускает сценарии для квестов Discord, отслеживает прогресс в отдельных профилях и сохраняет награды на компьютере.',
      en: 'A local-first desktop suite for running automated scenario pipelines, tracking progress across isolated profiles, and managing collected rewards with OS-level encryption (safeStorage) and SOCKS5/HTTP proxy routing.',
    },
    features: {
      ru: [
        'На вкладке «Запуск» можно выбрать задачи, подключения и число параллельных потоков.',
        'Для каждого подключения видны текущая задача, затраченное время и процент выполнения.',
        'В журнале можно отфильтровать действия, изменения статуса, прогресс и ошибки.',
        'В разделе «Награды» видны орбы, промокоды и статус выдачи. Список можно выгрузить в CSV или TXT.',
      ],
      en: [
        'Choose tasks, connections and the number of parallel workers on the Run tab.',
        'See the current task, elapsed time and completion percentage for each connection.',
        'Filter the journal by action, status change, progress update or error.',
        'Review Orbs, promo codes and claim status in Rewards. Export the list as CSV or TXT.',
      ],
    },
    limits: {
      ru: 'Сценарный движок читает локальный файл конфигурации. Для каждого подключения можно назначить свой HTTP- или SOCKS5-прокси. Системное хранилище safeStorage шифрует ключи API, адреса прокси и промокоды на устройстве.',
      en: 'The scenario engine reads a local configuration file and can route each connection through its own HTTP or SOCKS5 proxy. Electron’s safeStorage encrypts API keys, proxy addresses and promo codes on the device.',
    },
    stack: 'Electron · React · TypeScript · SQLite · safeStorage · SOCKS5',
    screenshots: [
      screenshot('run-dark', 1440, 1083, 'Запуск и прогресс задач', 'Run and task progress'),
      screenshot('rewards-dark', 1440, 1080, 'Награды и статусы выдачи', 'Rewards and claim status'),
      screenshot('journal-dark', 1440, 1080, 'Журнал событий', 'Event journal'),
      screenshot('export-dark', 1440, 1080, 'Экспорт наград', 'Export rewards'),
      screenshot('run-light', 1440, 1083, 'Запуск в светлой теме', 'Run in light mode'),
      screenshot('about-light', 1440, { ru: 1176, en: 1151 }, 'О приложении', 'About'),
    ],
  },
  {
    id: 'sainthours',
    name: 'Saint Hours',
    summary: {
      ru: 'Управление собственными Steam-аккаунтами и игровыми сессиями.',
      en: 'Manage your own Steam accounts and game sessions.',
    },
    description: {
      ru: 'Настольное приложение для управления собственными Steam-аккаунтами и игровыми сессиями. Добавляйте аккаунты, выбирайте доступные игры, запускайте и останавливайте активность, а также просматривайте историю и логи.',
      en: 'A desktop app for managing your own Steam accounts and game sessions. Add accounts, choose available games, start or stop activity, and review history and logs.',
    },
    features: {
      ru: [
        'Добавление аккаунта через логин и пароль или QR-код. Steam Guard обрабатывается по запросу Steam.',
        'Локальный импорт файлов .maFile с предварительной проверкой каждого файла.',
        'Запуск и остановка активности для отдельных аккаунтов или групп; поиск и фильтры по списку.',
        'График показывает время сессий по дням. В истории есть разбивка по аккаунтам и играм.',
        'Для каждого аккаунта можно выбрать прямое подключение или прокси.',
      ],
      en: [
        'Add an account with a username and password or QR code. Handle Steam Guard when Steam requests it.',
        'Import local .maFile files after a validation step for each file.',
        'Start or stop activity for individual accounts or groups, and search or filter the account list.',
        'View daily session time on a chart and break down your history by account or game.',
        'Choose a direct connection or a proxy for each account.',
      ],
    },
    limits: {
      ru: 'Таймер показывает длительность локальной сессии. Игровое время, которое учёл Steam, отображается отдельно в библиотеке. Saint Hours использует сторонние библиотеки и не связан с Valve.',
      en: 'The timer shows local session duration. The game library lists playtime reported by Steam separately. Saint Hours uses third-party libraries and is not affiliated with Valve.',
    },
    stack: 'Electron · React · TypeScript · Zustand · SQLite · steam-user · steam-session · steam-totp · Vite',
    screenshots: [
      screenshot('accounts', 1520, 960, 'Аккаунты и активные сессии', 'Accounts and active sessions'),
      screenshot('games', 1520, 948, 'Библиотека игр', 'Game library'),
      screenshot('statistics', 1520, 926, 'Статистика за неделю', 'Weekly statistics'),
      screenshot('settings', 1520, 1260, 'Настройки', 'Settings'),
      screenshot('logs', 1520, 968, 'Логи сессий', 'Session logs'),
      screenshot('proxies', 1520, 1152, 'Настройки прокси', 'Proxy settings'),
    ],
  },
] as const

type CoreProduct = typeof coreProducts[number]
type CoreProductId = CoreProduct['id']

function CoreProducts({
  locale,
  productId,
  onSelectProduct,
  onBack,
}: {
  locale: 'ru' | 'en'
  productId: CoreProductId | null
  onSelectProduct: (id: CoreProductId) => void
  onBack: () => void
}) {
  const [selected, setSelected] = useState(0)
  useLayoutEffect(() => {
    // A taller screenshot can push the focused thumbnail below the viewport.
    const focused = document.activeElement
    if (focused?.matches('.core-product-screen:focus-visible')) focused.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return <section className="core-products" aria-label={t('Core Products')}>
    {productId ? (() => {
      const product = coreProducts.find(item => item.id === productId)!
      const shot = product.screenshots[selected][locale]
      const base = `/core-products/${product.id}`
      const descriptionId = `${product.id}-detail-description`
      const imageId = `${product.id}-detail-image`
      const galleryLabel = locale === 'ru' ? `Снимки ${product.name}` : `${product.name} screenshots`
      return <>
        <a
          className="core-product-detail-back"
          href="/?section=core-products"
          aria-describedby={`${product.id}-detail-title`}
          onClick={event => {
            if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
              event.preventDefault()
              onBack()
            }
          }}
        ><ArrowLeft size={18} aria-hidden="true" /><span>{locale === 'ru' ? 'Назад' : 'Back'}</span></a>
        <article className="core-product-detail" id={`${product.id}-detail`} aria-labelledby={`${product.id}-detail-title`}>
          <div className="core-product-detail-grid">
            <figure className="core-product-gallery">
              <div className="core-product-main-image" style={{ aspectRatio: `${shot.width} / ${shot.height}` }}>
                <img
                  id={imageId}
                  src={`${base}/${shot.file}`}
                  alt={`${product.name}: ${shot.label}`}
                  width={shot.width}
                  height={shot.height}
                  fetchPriority="high"
                />
              </div>
              <div className="core-product-screens" role="group" aria-label={galleryLabel}>
                {product.screenshots.map((item, index) => {
                  const { label, file, width, height } = item[locale]
                  return <button
                    key={item.ru.file}
                    type="button"
                    className="core-product-screen"
                    aria-label={`${label} (${index + 1} ${locale === 'ru' ? 'из' : 'of'} ${product.screenshots.length})`}
                    aria-pressed={selected === index}
                    aria-controls={imageId}
                    onClick={() => setSelected(index)}
                  >
                    <img src={`${base}/${file}`} alt="" width={width} height={height} loading="lazy" />
                  </button>
                })}
              </div>
              <figcaption>
                {locale === 'ru' ? 'На снимках показаны демонстрационные данные.' : 'Screenshots show demo data.'}
                {product.id === 'sainthours' && locale === 'en' && ' The app is in Russian. These screenshots were translated for the portfolio.'}
              </figcaption>
            </figure>
            <aside className="core-product-detail-copy">
              <h2 id={`${product.id}-detail-title`}>{product.name}</h2>
              <p id={descriptionId}>{product.description[locale]}</p>
              <h3>{locale === 'ru' ? 'Возможности' : 'Features'}</h3>
              <ul className="core-product-features">
                {product.features[locale].map(feature => <li key={feature}>{feature}</li>)}
              </ul>
              <p className="core-product-limit">{product.limits[locale]}</p>
              <h3>{locale === 'ru' ? 'Стек' : 'Stack'}</h3>
              <p className="core-product-stack">{product.stack}</p>
            </aside>
          </div>
        </article>
      </>
    })() : <div className="core-products-grid">
      {coreProducts.map((product, index) => {
        const shot = product.screenshots[0][locale]
        const titleId = `${product.id}-tile-title`
        const summaryId = `${product.id}-tile-summary`
        return <article className="core-product-tile" id={`core-product-tile-${product.id}`} key={product.id}>
          <a
            className="core-product-tile-link"
            href={`/?section=core-products&product=${product.id}`}
            aria-labelledby={titleId}
            aria-describedby={summaryId}
            onClick={event => {
              if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                event.preventDefault()
                onSelectProduct(product.id)
              }
            }}
          >
            <div className="core-product-tile-preview">
              <img
                src={`/core-products/${product.id}/${shot.file}`}
                alt={`${product.name}: ${shot.label}`}
                width={shot.width}
                height={shot.height}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'auto'}
              />
            </div>
            <div className="core-product-tile-caption">
              <h2 id={titleId}>{product.name}</h2>
              <p id={summaryId}>{product.summary[locale]}</p>
            </div>
          </a>
        </article>
      })}
    </div>}
  </section>
}

function restoreProject() {
  if (!document.referrer || location.hash || location.search) return
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (navigation?.type !== 'navigate') return
  const previous = new URL(document.referrer)
  if (previous.origin !== location.origin) return
  const project = galleryProjects.find(item => previous.pathname === `/mini-apps/${item.folder}/`)
  if (!project) return
  const link = document.querySelector<HTMLAnchorElement>(`#project-${project.id}-title a`)
  const figure = link?.closest('figure')
  if (figure && figure.getBoundingClientRect().bottom > innerHeight) figure.scrollIntoView({ block: 'center' })
  link?.focus({ preventScroll: true })
}

const crossPausedKey = 'portfolio:cross-paused'
function readCrossPaused() {
  try { return localStorage.getItem(crossPausedKey) === 'true' } catch { return false }
}
function sendCrossPause(frame: HTMLIFrameElement | null, paused: boolean) {
  frame?.contentWindow?.postMessage({ type: 'portfolio-cross:pause', paused }, location.origin)
}

function Gallery() {
  const locale = useLocale()
  const appearance = useAppearance()
  const [crossPaused, setCrossPaused] = useState(readCrossPaused)
  const crossFrame = useRef<HTMLIFrameElement>(null)
  const sections = [{ id: 'core-products', label: 'Core Products' }, { id: 'mini-apps', label: 'Mini-apps' }, { id: 'roblox', label: 'Roblox Scripts' }, { id: 'bots', label: 'Tg bots' }, { id: 'other', label: 'Other projects' }, { id: 'links', label: locale === 'ru' ? 'Ссылки' : 'Links' }]
  const getRoute = () => {
    const query = new URLSearchParams(location.search)
    const value = query.get('section')
    const section = sections.some(section => section.id === value) ? value! : 'mini-apps'
    const script = section === 'roblox' ? robloxScripts.find(item => item.id === query.get('script')) ?? null : null
    const requestedProduct = query.get('product')
    const productId = section === 'core-products' && coreProducts.some(product => product.id === requestedProduct)
      ? requestedProduct as CoreProductId
      : null
    return { section, script, productId }
  }
  const [route, setRoute] = useState(getRoute)
  const { section, script, productId } = route
  const previousProductId = useRef<CoreProductId | null | undefined>(undefined)
  useLayoutEffect(restoreProject, [])
  useEffect(() => {
    const pop = () => setRoute(getRoute())
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  function chooseSection(value: string, scriptId: string | null = null) {
    if (value === 'core-products' && productId) return showCoreProducts()
    const url = new URL(location.href)
    url.hash = ''
    if (value === 'mini-apps') url.searchParams.delete('section')
    else url.searchParams.set('section', value)
    if (value === 'roblox' && scriptId) url.searchParams.set('script', scriptId)
    else url.searchParams.delete('script')
    url.searchParams.delete('product')
    if (url.href !== location.href) history.pushState(null, '', url)
    setRoute(getRoute())
    window.scrollTo(0, 0)
  }
  const selectedSection = sections.find(item => item.id === section)!
  useEffect(() => {
    const title = coreProducts.find(product => product.id === productId)?.name ?? t(selectedSection.label)
    document.title = script ? `${script.name}: SaintHub` : `${title}: ${locale === 'ru' ? 'портфолио проектов' : 'project portfolio'}`
  }, [locale, section, script, productId])
  useEffect(() => sendCrossPause(crossFrame.current, crossPaused), [crossPaused])
  function toggleCrossMotion() {
    const nextPaused = !crossPaused
    try { localStorage.setItem(crossPausedKey, String(nextPaused)) } catch { /* The control still works for this page. */ }
    setCrossPaused(nextPaused)
  }
  useLayoutEffect(() => {
    const previous = previousProductId.current
    previousProductId.current = productId
    // Leave the skip link first in the tab order on a direct gallery visit.
    if (previous === undefined && section === 'core-products' && !productId) return
    if (previous !== productId && section === 'core-products') {
      const target = productId ? '.core-product-detail-back' : `#core-product-tile-${previous} .core-product-tile-link`
      document.querySelector<HTMLAnchorElement>(target)?.focus()
    } else if (section !== 'mini-apps' && !productId) {
      document.getElementById('gallery-title')?.focus({ preventScroll: true })
    }
  }, [productId, section, script])
  function chooseCoreProduct(id: CoreProductId) {
    const url = new URL(location.href)
    url.hash = ''
    url.searchParams.set('section', 'core-products')
    url.searchParams.set('product', id)
    url.searchParams.delete('script')
    if (url.href !== location.href) history.pushState({ fromCoreProducts: true }, '', url)
    setRoute(getRoute())
    window.scrollTo(0, 0)
  }
  function showCoreProducts() {
    if (history.state?.fromCoreProducts) {
      history.back()
      return
    }
    // A direct product URL has no preceding gallery entry.
    const url = new URL(location.href)
    url.hash = ''
    url.searchParams.set('section', 'core-products')
    url.searchParams.delete('product')
    url.searchParams.delete('script')
    history.replaceState(null, '', url)
    setRoute(getRoute())
    window.scrollTo(0, 0)
  }
  return <>
    <iframe
      ref={crossFrame}
      className="portfolio-cross-background"
      src="/wallpapers/portfolio-cross.html"
      title={t('Декоративный фон с вращающимся крестом')}
      aria-hidden="true"
      tabIndex={-1}
      onLoad={event => sendCrossPause(event.currentTarget, crossPaused)}
    />
    <a
      className="portfolio-skip-link"
      href="#gallery-main"
      onClick={event => {
        if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault()
          const main = document.getElementById('gallery-main')
          main?.focus({ preventScroll: true })
          main?.scrollIntoView({ block: 'start' })
        }
      }}
    >{t('К проектам')}</a>
    <div className="portfolio-topbar" id="portfolio-top" tabIndex={-1}><nav className="portfolio-nav" aria-label={t('Разделы портфолио')}>
      {sections.map(item => <a key={item.id} href={item.id === 'mini-apps' ? '/' : `/?section=${item.id}`} aria-current={section === item.id ? 'page' : undefined} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); chooseSection(item.id) } }}>{t(item.label)}</a>)}
    </nav></div>
    <header className="gallery-header">
      <div className="gallery-heading"><h1 id="gallery-title" tabIndex={-1}>{script?.name ?? t(selectedSection.label)}</h1></div>
      <div className="gallery-header-actions">
        <button
          type="button"
          className="cross-motion-toggle"
          aria-label={t(crossPaused ? 'Возобновить вращение креста' : 'Приостановить вращение креста')}
          title={t(crossPaused ? 'Возобновить вращение креста' : 'Приостановить вращение креста')}
          aria-pressed={crossPaused}
          onClick={toggleCrossMotion}
        >{crossPaused ? <Play size={19} /> : <Pause size={19} />}</button>
        <Preferences />
      </div>
    </header>
    <main id="gallery-main" className="gallery-main" tabIndex={-1}>
      {section === 'core-products' ? <CoreProducts key={productId} locale={locale} productId={productId} onSelectProduct={chooseCoreProduct} onBack={showCoreProducts} /> : section === 'mini-apps' ? <section id="collection" className="collection" aria-label={t('Mini-apps')}>
        <div className="gallery-grid">
          {galleryProjects.map((variant, index) => <article className="variant-card" key={variant.id}>
            <figure className="variant-figure">
                <div className="variant-preview"><img
                  alt={t(`Пример ${t(variant.name)}`)}
                  src={variant.kind === 'experience' ? `/previews/${locale}/${appearance}/${variant.id}.webp` : `/previews/${locale}/store.webp`}
                  onError={event => { const fallback = `/previews/${variant.id}.webp`; if (new URL(event.currentTarget.src).pathname !== fallback) event.currentTarget.src = fallback }}
                  loading={index < 3 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'} width="960" height="720"
                /></div>
                <figcaption className="variant-caption">
                  <h2 id={`project-${variant.id}-title`}><a className="variant-project" href={variantUrl(variant)} aria-describedby={`project-${variant.id}-description project-${variant.id}-stack`}>{t(variant.name)}</a></h2>
                  <p id={`project-${variant.id}-description`}>{sceneDescriptions[variant.id]?.[locale] ?? t(variant.kind === 'experience' ? experienceDescriptions[variant.id] : variant.subtitle)}</p>
                  <p id={`project-${variant.id}-stack`} className="variant-stack"><span>{t('Стек')}:</span> {projectStacks[variant.id]}</p>
                </figcaption>
              </figure>
          </article>)}
        </div>
       </section> : section === 'roblox' ? <RobloxSection selected={script} onSelect={id => chooseSection('roblox', id)} /> : section === 'bots' ? <TelegramBots /> : section === 'other' ? <OtherProjects /> : section === 'links' ? <section id="links" className="portfolio-links" aria-labelledby="links-title">
         <section className="portfolio-about" aria-labelledby="about-title">
           <h2 id="about-title">{t('Обо мне')}</h2>
           <p><strong>{t('Стек')}:</strong> {aboutStack}</p>
           <p className="portfolio-about-subhead">{t('Что я делаю')}:</p>
           <ul className="portfolio-about-list">
             {aboutWork.map(item => <li key={item}>{item}</li>)}
           </ul>
           <p className="portfolio-about-background">Background: Bug Hunting &amp; QA (security-first approach &amp; API testing).</p>
         </section>
         <h2 id="links-title">{t('Мои соцсети')}</h2>
        <ul className="portfolio-links-list">
          <li className="portfolio-link">
            <a className="portfolio-link-telegram" href="https://t.me/rngtf" target="_blank" rel="noopener noreferrer">
              <img src="/links/telegram.svg" width="28" height="28" alt="" aria-hidden="true" />
              <span><span className="portfolio-link-label">Telegram</span><span className="portfolio-link-value" translate="no">@rngtf</span></span>
            </a>
          </li>
          <li className="portfolio-link">
            <span className="portfolio-link-discord">
              <img src="/links/discord.svg" width="28" height="28" alt="" aria-hidden="true" />
              <span><span className="portfolio-link-label">Discord</span><span className="portfolio-link-value" translate="no">k1lledname</span></span>
            </span>
          </li>
          <li className="portfolio-link">
            <a className="portfolio-link-github" href="https://github.com/tokyotokyo-dev" target="_blank" rel="noopener noreferrer">
              <img src="/links/github.svg" width="28" height="28" alt="" aria-hidden="true" />
              <span><span className="portfolio-link-label">GitHub</span><span className="portfolio-link-value" translate="no">tokyotokyo-dev</span></span>
            </a>
          </li>
        </ul>
      </section> : <section className="portfolio-empty" aria-label={t(selectedSection.label)}><p>{t('Работы в этом разделе пока не добавлены.')}</p><a href="/" onClick={event => { event.preventDefault(); chooseSection('mini-apps') }}>{t('Открыть мини-приложения')}</a></section>}
    </main>
    {(section === 'mini-apps' || section === 'bots' || section === 'other') && <footer className="gallery-footer"><a href="#portfolio-top">{t('Наверх')}</a></footer>}
  </>
}

const root = createRoot(document.getElementById('root')!)
root.render(<Gallery />)
import.meta.hot?.dispose(() => root.unmount())
