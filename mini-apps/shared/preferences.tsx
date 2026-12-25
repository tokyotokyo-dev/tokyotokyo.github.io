import { useSyncExternalStore } from 'react'
import { Moon, Sun } from './icons'
import { translateEnglish } from './translations'
import './preferences.css'

export type Appearance = 'light' | 'dark'
export type Locale = 'ru' | 'en'
const appearanceKey = 'portfolio:appearance'
const localeKey = 'portfolio:locale'
const media = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
function read(key: string) { try { return localStorage.getItem(key) } catch { return null } }
function savedAppearance() { const value = read(appearanceKey); return value === 'light' || value === 'dark' ? value : null }
function savedLocale(): Locale { return read(localeKey) === 'en' ? 'en' : 'ru' }
let appearance: Appearance = savedAppearance() ?? (media.matches ? 'dark' : 'light')
let locale = savedLocale()
function publish() { listeners.forEach(listener => listener()) }
function isStoreDocument() { return !!document.documentElement.dataset.style || document.documentElement.dataset.appearanceLock === 'dark' || /^\/mini-apps\/(store|0\d-|10-)/.test(location.pathname) }
function applyAppearance() {
  if (isStoreDocument()) {
    delete document.documentElement.dataset.appearance
    document.documentElement.style.colorScheme = 'dark'
    return
  }
  document.documentElement.dataset.appearance = appearance
  document.documentElement.style.colorScheme = appearance
  requestAnimationFrame(() => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).backgroundColor))
}
function syncStoreTitle() {
  if (!isStoreDocument()) return
  const title = document.title ?? ''
  const next = locale === 'en' ? title.replace(/ — (?:магазин|mini-app)$/, ': store') : title.replace(/(?:: store| — mini-app)$/, ' — магазин')
  if (next !== title) document.title = next
}
function applyLocale() { document.documentElement.lang = locale; syncStoreTitle() }
applyAppearance(); applyLocale()
if (isStoreDocument() && typeof MutationObserver !== 'undefined') {
  const title = document.querySelector('title')
  if (title) new MutationObserver(syncStoreTitle).observe(title, { childList: true, characterData: true, subtree: true })
}
media.addEventListener('change', () => { if (!savedAppearance()) { appearance = media.matches ? 'dark' : 'light'; applyAppearance(); publish() } })
window.addEventListener('storage', event => {
  if (event.key === appearanceKey || event.key === null) { appearance = savedAppearance() ?? (media.matches ? 'dark' : 'light'); applyAppearance() }
  if (event.key === localeKey || event.key === null) { locale = savedLocale(); applyLocale() }
  publish()
})
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export function useAppearance() { return useSyncExternalStore(subscribe, () => appearance) }
export function useLocale() { return useSyncExternalStore(subscribe, () => locale) }
export function t(text: string): string {
  const value = text.trim()
  if (!value) return text
  const key = value.replace(/\s+/g, ' ')
  const translated = locale === 'ru' ? translateRussian(value, key) : translateEnglish(value, location.pathname)
  if (translated === value) return text
  return `${text.match(/^\s*/)?.[0] ?? ''}${translated}${text.match(/\s*$/)?.[0] ?? ''}`
}
const russianNames: Record<string, string> = {
  'Falling Sand': 'Падающий песок', 'Lo-fi Lab': 'Lo-fi лаборатория', 'Glitch Studio': 'Глитч-студия', Turntable: 'Виниловый пульт',
  'Pixel Stickers': 'Пиксельные стикеры', 'Night Drive': 'Ночное вождение', Lockpick: 'Отмычка',
  'Core Products': 'Основные продукты', 'Mini-apps': 'Мини-приложения', 'Roblox Scripts': 'Скрипты Roblox', 'Tg bots': 'Telegram-боты', 'Other projects': 'Другие проекты',
}
const russianMusic: Record<string, string> = { Kick: 'Бочка', Snare: 'Малый', 'Hi-hat': 'Хэты', Hat: 'Хэт', Perc: 'Перкуссия', Bass: 'Бас', Keys: 'Клавиши', Stab: 'Акцент', Swing: 'Свинг', Pitch: 'Питч', Cue: 'В начало' }
function translateRussian(value: string, key: string) {
  if (Object.hasOwn(russianNames, key)) return russianNames[key]
  if (Object.hasOwn(russianMusic, key)) return russianMusic[key]
  const track = '(Kick|Snare|Hi-hat|Hat|Perc|Bass|Keys|Stab)'
  const label = value.match(new RegExp(`^(Громкость|Сэмпл) ${track}$`))
  if (label) return `${label[1]} ${russianMusic[label[2]]}`
  const step = value.match(new RegExp(`^${track}([,:] .+)$`))
  if (step) return `${russianMusic[step[1]]}${step[2]}`
  return value.replace(/^Сбросить pitch ([AB])$/, 'Сбросить питч $1').replace(/^Вернуть встроенный loop ([AB])$/, 'Вернуть встроенную запись $1').replace(/^Свой файл · loop$/, 'Свой файл · повтор')
}
export function formatNumber(value: number) { return value.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US') }

export function Preferences({ theme = true, announceCurrentLocale = false }: { theme?: boolean; announceCurrentLocale?: boolean }) {
  const current = useAppearance()
  const language = useLocale()
  const label = t(current === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему')
  const localeAction = `${announceCurrentLocale ? `${language.toUpperCase()}: ` : ''}${language === 'ru' ? 'Switch to English' : 'Switch to Russian'}`
  return <div className="portfolio-preferences" role="group" aria-label={t('Язык и тема')}>
    <button type="button" className="locale-toggle" aria-label={localeAction} title={language === 'ru' ? 'Switch to English' : 'Switch to Russian'} onClick={() => {
      locale = language === 'ru' ? 'en' : 'ru'
      try { localStorage.setItem(localeKey, locale) } catch { /* Selection still works for this page. */ }
      applyLocale(); publish()
    }}>{language.toUpperCase()}</button>
    {theme && <button type="button" className="appearance-toggle" aria-label={label} title={label} aria-pressed={current === 'dark'} onClick={() => {
      appearance = current === 'dark' ? 'light' : 'dark'
      try { localStorage.setItem(appearanceKey, appearance) } catch { /* Selection still works for this page. */ }
      applyAppearance(); publish()
    }}>{current === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}</button>}
  </div>
}
