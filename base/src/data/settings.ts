export type CountForms = [one: string, few: string, many: string]
export type CategoryRename = { from: string; to: string }
export type LoyaltyLevel = { id: string; name: string; minimumSpend: number; discountPercent: number }
export type LoyaltyProgram = { enabled: boolean; levels: LoyaltyLevel[] }
export type FaqItem = { id: string; question: string; answer: string }
export type SupportContact = { id: string; type: 'telegram' | 'phone'; value: string }

export const productCountForms: CountForms = ['товар', 'товара', 'товаров']
export const pairCountForms: CountForms = ['пара', 'пары', 'пар']

export type StoreSettings = {
  revision?: string
  name: string
  tagline: string
  heroTitle: string
  heroDescription: string
  heroButtonText: string
  announcement: string
  categories: string[]
  catalogAllLabel: string
  categoryUnits: Record<string, CountForms>
  pickupAddress: string
  pickupHours: string
  welcomeMessage: string
  loyaltyProgram: LoyaltyProgram
  faqItems: FaqItem[]
  returnPolicyText: string
  supportContacts: SupportContact[]
  supportTelegram: string
  supportPhone: string
}

const legacyTelegramContactId = '00000000-0000-4000-8000-000000000001'
const legacyPhoneContactId = '00000000-0000-4000-8000-000000000002'

export function supportContactsOf(settings: Pick<StoreSettings, 'supportContacts' | 'supportTelegram' | 'supportPhone'>): SupportContact[] {
  if (settings.supportContacts.length > 0) return settings.supportContacts
  return [
    ...(settings.supportTelegram.trim() ? [{ id: legacyTelegramContactId, type: 'telegram' as const, value: settings.supportTelegram }] : []),
    ...(settings.supportPhone.trim() ? [{ id: legacyPhoneContactId, type: 'phone' as const, value: settings.supportPhone }] : []),
  ]
}

// Initial fallbacks match the database's first-run defaults. Saved settings come from /api/settings.
export const defaultSettings: StoreSettings = {
  name: 'Bestik Store',
  tagline: '',
  heroTitle: 'Новая\nколлекция',
  heroDescription: '',
  heroButtonText: 'Смотреть новинки',
  announcement: '',
  categories: ['Зимняя', 'Летняя'],
  catalogAllLabel: 'Вся обувь',
  categoryUnits: { Зимняя: [...pairCountForms], Летняя: [...pairCountForms] },
  pickupAddress: '',
  pickupHours: '',
  welcomeMessage: 'Добро пожаловать в Bestik Store.',
  loyaltyProgram: { enabled: false, levels: [] },
  faqItems: [
    { id: 'size', question: 'Как выбрать размер?', answer: 'Размеры и размерная сетка — в карточке товара. Зачёркнутых размеров нет в наличии. Для отдельных моделей замеры могут отсутствовать.' },
    { id: 'composition', question: 'Где указан состав?', answer: 'В разделе «Состав» в карточке товара. Рекомендации по уходу — на упаковке.' },
    { id: 'delivery', question: 'Как получить заказ?', answer: 'Доставка по вашему адресу бесплатная. Можно выбрать самовывоз с примеркой, если указан адрес пункта.' },
    { id: 'payment', question: 'Как оплатить заказ?', answer: 'Оплата после примерки. Предоплата при оформлении не требуется.' },
    { id: 'orders', question: 'Где посмотреть заказы?', answer: 'В профиле, в разделе «Мои заказы». Добавление товара в корзину не создаёт заказ.' },
    { id: 'perks', question: 'Доступны ли бонусы и промокоды?', answer: 'Бонусы и промокоды недоступны.' },
  ],
  returnPolicyText: 'Условия обмена и возврата не указаны.',
  supportContacts: [],
  supportTelegram: '',
  supportPhone: '',
}

