import type { CartItem } from './catalog'
import type { AppliedDiscount, Discount, OrderQuote } from './discounts'

export type OrderCustomer = { name: string } & (
  { phone: string; telegramUsername?: never } | { telegramUsername: string; phone?: never }
)

export function normalizeTelegramUsername(value: string) {
  return `@${value.trim().replace(/^@/, '').toLowerCase()}`
}

export function validTelegramUsername(value: string) {
  return /^@?[A-Za-z][A-Za-z0-9_]{0,31}$/.test(value.trim())
}

// Keep the contact syntax aligned with server/orders.mjs; ownership is verified separately.
export function validOrderPhone(value: string) {
  const phone = value.trim()
  const digits = phone.replace(/\D/g, '')
  return phone.length >= 7 && phone.length <= 40 && /^\+?[\d\s().-]+$/.test(phone)
    && digits.length >= 7 && digits.length <= 15 && !/^(\d)\1+$/.test(digits)
}

export function orderContact(customer: OrderCustomer) {
  return customer.telegramUsername ?? customer.phone
}

export type CheckoutAttempts = {
  ids: Map<string, string>
  lastInput: OrderInput | null
  lastQuote: OrderQuote | null
  buyerId?: number
  authSnapshot?: string
}

export type RejectedCheckout = { message: string; priceMismatch: boolean }

export type OrderInput = {
  requestId: string
  items: CartItem[]
  expectedTotal: number
  distributorCode?: string
  customer: OrderCustomer
  fulfillment: { method: 'delivery'; address: string } | { method: 'pickup' }
  comment: string
}

export type Order = {
  id: string
  number: number
  createdAt: string
  status: 'new' | 'completed'
  paymentStatus: 'unpaid' | 'paid'
  paymentMethod: 'after-fitting'
  completedAt?: string
  deliveryPrice: number
  total: number
  subtotal?: number
  discountAmount?: number
  discount?: Discount | null
  appliedDiscount?: AppliedDiscount | null
  customer: OrderCustomer
  fulfillment: { method: 'delivery' | 'pickup'; address: string; pickupHours?: string }
  comment: string
  items: { productId: string; name: string; image: string; size: string; color: string; quantity: number; unitPrice: number; lineTotal: number }[]
}
