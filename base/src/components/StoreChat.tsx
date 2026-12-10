import { useId } from 'react'
import { ChevronDown, MessageCircle } from 'lucide-react'
import type { FaqItem, SupportContact } from '../data/settings'
import { StoreSupportContacts } from './StoreSupportContacts'
import '../account.css'

export function StoreChat({ faqItems, supportContacts }: { faqItems: FaqItem[]; supportContacts: SupportContact[] }) {
  const titleId = useId()
  const faqId = useId()

  return <section className="account-page store-chat" aria-labelledby={titleId}>
    <header className="account-page-header">
      <div><h1 id={titleId}>Чат с магазином</h1></div>
      <MessageCircle size={26} strokeWidth={1.5} className="account-header-icon" aria-hidden="true" />
    </header>

    {supportContacts.length === 0 && <div className="account-service-note">
      <MessageCircle size={20} strokeWidth={1.6} aria-hidden="true" />
      <p>Чат временно недоступен</p>
    </div>}

    <section className="store-support-panel" aria-label="Контакты поддержки">
      {supportContacts.length > 0 && <p>Для связи используйте контакты магазина.</p>}
      <StoreSupportContacts contacts={supportContacts} compact />
    </section>

    <section className="store-chat-faq" aria-labelledby={faqId}>
      <div className="account-section-heading"><h2 id={faqId}>Частые вопросы</h2></div>
      <div className="account-disclosure-list">{faqItems.map(item => <details className="account-disclosure" key={item.id}><summary><span data-localize={false}>{item.question}</span><ChevronDown size={17} strokeWidth={1.7} aria-hidden="true" /></summary><p data-localize={false}>{item.answer}</p></details>)}</div>
    </section>
  </section>
}
