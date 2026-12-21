import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useLocale } from '../mini-apps/shared/preferences'
import { DiscordCommunity } from './discord'
import { robloxScripts, scriptUrl, type RobloxScript } from './roblox-data'
import { scriptDescriptions } from './roblox-descriptions'
import './roblox.css'

type Props = { selected: RobloxScript | null; onSelect: (id: string | null) => void }
const internal = (event: MouseEvent<HTMLAnchorElement>) => !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0

function ScriptDetail({ script, onSelect }: { script: RobloxScript; onSelect: Props['onSelect'] }) {
  const locale = useLocale()
  const text = (ru: string, en: string) => locale === 'ru' ? ru : en
  const [copied, setCopied] = useState<'idle' | 'copied' | 'manual'>('idle')
  const description = scriptDescriptions[script.id]
  const languageIndex = locale === 'ru' ? 0 : 1
  const code = useRef<HTMLElement>(null)
  useEffect(() => { setCopied('idle') }, [script.id])
  useEffect(() => {
    if (copied !== 'copied') return
    const timeout = setTimeout(() => setCopied('idle'), 2500)
    return () => clearTimeout(timeout)
  }, [copied])
  const copy = async () => {
    try { await navigator.clipboard.writeText(script.code); setCopied('copied') }
    catch {
      if (code.current) {
        const range = document.createRange()
        range.selectNodeContents(code.current)
        const selection = window.getSelection()
        selection?.removeAllRanges(); selection?.addRange(range)
      }
      setCopied('manual')
    }
  }
  return <article className="script-detail">
    <a className="script-back" href="/?section=roblox" onClick={event => { if (internal(event)) { event.preventDefault(); onSelect(null) } }}>{text('Все скрипты Roblox', 'All Roblox scripts')}</a>
    <div className="script-workspace">
      <div className="script-game"><img src={`/roblox/${script.id}.webp`} alt={script.name} width="512" height="512" /><a href={`https://www.roblox.com/games/${script.placeId}/`} target="_blank" rel="noopener noreferrer">{text('Игра в Roblox', 'Game on Roblox')}</a></div>
      <section className="script-source" aria-labelledby="script-source-heading">
        <div className="script-source-header"><h2 id="script-source-heading">{text('Скрипт', 'Script')}</h2><button className="gallery-button" onClick={() => void copy()}>{copied === 'copied' ? text('Скопировано', 'Copied') : text('Скопировать', 'Copy script')}</button></div>
        <p className="script-stack"><span>{text('Стек', 'Stack')}:</span> {script.stack}</p>
        {script.note && <p className="script-note">{script.note}</p>}
        <pre tabIndex={0} aria-label={text('Код скрипта', 'Script code')}><code ref={code}>{script.code}</code></pre>
        <p className="script-copy-status" role="status">{copied === 'manual' ? text('Код выделен. Скопируйте его через меню браузера или Ctrl+C.', 'Code selected. Copy it using your browser menu or Ctrl+C.') : copied === 'copied' ? text('Скрипт скопирован в буфер обмена.', 'Script copied to clipboard.') : ''}</p>
        {description && <details className="script-description" key={script.id} open>
          <summary>{text('Описание', 'Description')}</summary>
          <div className="script-description-content">
            {description.title && <h3>{description.title}</h3>}
            {description.sections.map((section, index) => <section key={index}>
              {section.heading && <h3>{section.heading[languageIndex]}</h3>}
              <ul>{section.items.map((item, itemIndex) => <li key={itemIndex}>{item[languageIndex]}</li>)}</ul>
            </section>)}
          </div>
        </details>}
      </section>
    </div>
  </article>
}

export function RobloxSection({ selected, onSelect }: Props) {
  const locale = useLocale()
  const text = (ru: string, en: string) => locale === 'ru' ? ru : en
  return <div className="roblox-section">
    {selected ? <ScriptDetail script={selected} onSelect={onSelect} /> : <section className="roblox-grid" aria-label={text('Скрипты для игр Roblox', 'Scripts for Roblox games')}>
      {robloxScripts.map(script => <article className="roblox-card" key={script.id}><figure className="variant-figure"><div className="roblox-avatar"><img src={`/roblox/${script.id}.webp`} alt={script.name} width="512" height="512" /></div><figcaption className="variant-caption"><h2><a className="variant-project" href={scriptUrl(script.id)} onClick={event => { if (internal(event)) { event.preventDefault(); onSelect(script.id) } }}>{script.name}</a></h2><p className="project-stack"><span>{text('Стек', 'Stack')}:</span> {script.stack}</p></figcaption></figure></article>)}
    </section>}
    <DiscordCommunity />
  </div>
}
