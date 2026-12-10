import { MessageCircle, Phone } from 'lucide-react'
import { validOrderPhone, validTelegramUsername } from '../data/orders'
import type { SupportContact } from '../data/settings'
import '../account.css'

export function StoreSupportContacts({ contacts, compact = false }: {
  contacts: SupportContact[]
  compact?: boolean
}) {
  const validContacts = contacts.flatMap<{
    id: string
    type: 'telegram' | 'phone'
    value: string
    href: string
  }>(contact => {
    if (contact.type === 'telegram' && validTelegramUsername(contact.value)) {
      const username = contact.value.trim().replace(/^@/, '')
      return [{ id: contact.id, type: 'telegram' as const, value: `@${username}`, href: `https://t.me/${encodeURIComponent(username)}` }]
    }
    if (contact.type === 'phone' && validOrderPhone(contact.value)) {
      return [{ id: contact.id, type: 'phone' as const, value: contact.value, href: `tel:${contact.value.trim().replace(/[^+\d]/g, '')}` }]
    }
    return []
  })

  if (validContacts.length === 0) return <p className="checkout-hint store-support-empty">Контакты поддержки пока не указаны.</p>

  return <div className={`store-support-contacts${compact ? ' store-support-contacts-compact' : ''}`} aria-label="Контакты поддержки магазина">
    {validContacts.map(contact => contact.type === 'telegram'
      ? <a className="store-support-contact" href={contact.href} target="_blank" rel="noopener noreferrer" key={contact.id}>
        <MessageCircle size={18} aria-hidden="true" /><span><strong>Telegram</strong><small>{contact.value}</small></span>
      </a>
      : <a className="store-support-contact" href={contact.href} key={contact.id}>
        <Phone size={18} aria-hidden="true" /><span><strong>Телефон</strong><small>{contact.value}</small></span>
      </a>)}
  </div>
}
