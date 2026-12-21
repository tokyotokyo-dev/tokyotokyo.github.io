import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Preferences, t, useLocale, useAppearance } from '../mini-apps/shared/preferences'
import { Pause, Play } from '../mini-apps/shared/icons'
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
  const sections = [{ id: 'mini-apps', label: 'Mini-apps' }, { id: 'roblox', label: 'Roblox Scripts' }, { id: 'bots', label: 'Tg bots' }, { id: 'other', label: 'Other projects' }, { id: 'links', label: locale === 'ru' ? 'Ссылки' : 'Links' }]
  const getRoute = () => {
    const query = new URLSearchParams(location.search)
    const value = query.get('section')
    const section = sections.some(section => section.id === value) ? value! : 'mini-apps'
    const script = section === 'roblox' ? robloxScripts.find(item => item.id === query.get('script')) ?? null : null
    return { section, script }
  }
  const [route, setRoute] = useState(getRoute)
  const { section, script } = route
  useLayoutEffect(restoreProject, [])
  useEffect(() => {
    const pop = () => setRoute(getRoute())
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  function chooseSection(value: string, scriptId: string | null = null) {
    const url = new URL(location.href)
    url.hash = ''
    if (value === 'mini-apps') url.searchParams.delete('section')
    else url.searchParams.set('section', value)
    if (value === 'roblox' && scriptId) url.searchParams.set('script', scriptId)
    else url.searchParams.delete('script')
    if (url.href !== location.href) history.pushState(null, '', url)
    setRoute(getRoute())
    window.scrollTo(0, 0)
  }
  const selectedSection = sections.find(item => item.id === section)!
  useEffect(() => {
    document.title = script ? `${script.name}: SaintHub` : `${t(selectedSection.label)}: ${locale === 'ru' ? 'портфолио проектов' : 'project portfolio'}`
  }, [locale, section, script])
  useEffect(() => sendCrossPause(crossFrame.current, crossPaused), [crossPaused])
  function toggleCrossMotion() {
    const nextPaused = !crossPaused
    try { localStorage.setItem(crossPausedKey, String(nextPaused)) } catch { /* The control still works for this page. */ }
    setCrossPaused(nextPaused)
  }
  useEffect(() => {
    if (section !== 'mini-apps') document.getElementById('gallery-title')?.focus({ preventScroll: true })
  }, [section, script])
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
    <a className="portfolio-skip-link" href="#gallery-main">{t('К проектам')}</a>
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
      {section === 'mini-apps' ? <section id="collection" className="collection" aria-label={t('Mini-apps')}>
        <div className="gallery-grid">
          {galleryProjects.map((variant, index) => <article className="variant-card" key={variant.id}>
            <figure className="variant-figure">
                <div className="variant-preview"><img src={variant.kind === 'experience' ? `/previews/${locale}/${appearance}/${variant.id}.webp` : `/previews/${locale}/store.webp`} onError={event => { const fallback = `/previews/${variant.id}.webp`; if (new URL(event.currentTarget.src).pathname !== fallback) event.currentTarget.src = fallback }} alt={t(`Пример ${t(variant.name)}`)} loading={index < 3 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'} width="960" height="720" /></div>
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
      </section> : <section className="portfolio-empty" aria-label={t(selectedSection.label)}><p>{t('Работы в этом разделе пока не добавлены.')}</p><a href="/" onClick={event => { event.preventDefault(); chooseSection('mini-apps') }}>{t('Открыть Mini-apps')}</a></section>}
    </main>
    {(section === 'mini-apps' || section === 'bots' || section === 'other') && <footer className="gallery-footer"><a href="#portfolio-top">{t('Наверх')}</a></footer>}
  </>
}

createRoot(document.getElementById('root')!).render(<Gallery />)
