import { useEffect, useRef, useState } from 'react'
import { useLocale } from '../mini-apps/shared/preferences'
import { discordApi, discordInvite } from './roblox-data'

type Community = { name: string; icon: string | null; description: string | null; members: number | null; online: number | null; updated: number }
let cached: Community | null = null
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null

export function DiscordCommunity() {
  const locale = useLocale()
  const text = (ru: string, en: string) => locale === 'ru' ? ru : en
  const [community, setCommunity] = useState<Community | null>(cached)
  const [busy, setBusy] = useState(false), [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const request = useRef(0)

  useEffect(() => {
    let active = true
    let controller: AbortController | null = null
    const refresh = async (force = false) => {
      if (document.hidden || controller) return
      if (!force && cached && Date.now() - cached.updated < 60000) { setCommunity(cached); return }
      controller = new AbortController()
      const current = ++request.current
      const timeout = setTimeout(() => controller?.abort(), 12000)
      setBusy(true)
      try {
        const response = await fetch(discordApi, { signal: controller.signal, credentials: 'omit' })
        if (!response.ok) throw new Error('Discord invite unavailable')
        const data = await response.json()
        const guild = data.guild
        if (!guild || typeof guild.id !== 'string' || !/^\d+$/.test(guild.id) || typeof guild.name !== 'string') throw new Error('Invalid Discord invite')
        const next: Community = {
          name: guild.name,
          icon: typeof guild.icon === 'string' && /^(a_)?[a-f0-9]+$/.test(guild.icon) ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128` : null,
          description: typeof guild.description === 'string' ? guild.description : null,
          members: number(data.approximate_member_count), online: number(data.approximate_presence_count),
          updated: Date.now(),
        }
        if (!active || current !== request.current) return
        cached = next
        setCommunity(next)
        setError(false)
      } catch {
        if (active && current === request.current) setError(true)
      } finally {
        clearTimeout(timeout)
        controller = null
        if (active && current === request.current) setBusy(false)
      }
    }
    void refresh(attempt > 0)
    const interval = setInterval(() => { void refresh() }, 60000)
    const visible = () => { if (!document.hidden) void refresh() }
    document.addEventListener('visibilitychange', visible)
    return () => { active = false; controller?.abort(); clearInterval(interval); document.removeEventListener('visibilitychange', visible) }
  }, [attempt])

  const format = (value: number | null) => value === null ? text('Нет данных', 'Unavailable') : value.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')
  return <section className="discord-community" aria-labelledby="discord-heading">
    <div className="discord-identity">
      {community?.icon && <img src={community.icon} width="64" height="64" alt="" onError={event => { event.currentTarget.hidden = true }} />}
      <div><h2 id="discord-heading">{community?.name ?? text('Сообщество в Discord', 'Discord community')}</h2>{community?.description && <p>{community.description}</p>}<a className="discord-invite" href={discordInvite} target="_blank" rel="noopener noreferrer">{text('Открыть Discord', 'Open Discord')}</a></div>
    </div>
    <div className="discord-information" aria-busy={busy}>
      {community ? <>
        <dl className="discord-counts"><div><dt>{text('В сети', 'Online')}</dt><dd>{format(community.online)}</dd></div><div><dt>{text('Участники', 'Members')}</dt><dd>{format(community.members)}</dd></div></dl>
      </> : !error && <p className="discord-loading" role="status">{text('Загрузка информации о сервере…', 'Loading server information…')}</p>}
      {error && <div className="discord-error" role="status"><p>{community ? text('Не удалось обновить данные. Показаны последние полученные.', 'Could not refresh. Showing the last received data.') : text('Не удалось загрузить данные сервера. Ссылка на Discord работает отдельно.', 'Could not load server data. You can still open Discord.')}</p><button className="gallery-button" onClick={() => setAttempt(value => value + 1)} disabled={busy}>{text('Повторить', 'Retry')}</button></div>}
    </div>
  </section>
}
