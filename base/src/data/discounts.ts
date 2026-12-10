export type Discount = { code: string; percent: number }
export type AppliedDiscount =
  | { source: 'distributor'; code: string; percent: number }
  | { source: 'loyalty'; levelName: string; percent: number }

export type DistributorCode = Discount & {
  id: string
  distributor: string
  maxUses: number
  usedCount: number
  active: boolean
  createdAt: string
}

export type DistributorCodeInput = {
  code: string
  distributor: string
  percent: number
  maxUses: number
  active: boolean
}

export type OrderQuote = {
  subtotal: number
  discountAmount: number
  total: number
  discount: Discount | null
  appliedDiscount?: AppliedDiscount | null
}

export function effectiveDiscount(value: { discount?: Discount | null; appliedDiscount?: AppliedDiscount | null }): AppliedDiscount | null {
  return value.appliedDiscount ?? (value.discount ? { source: 'distributor', ...value.discount } : null)
}

export const normalizeDistributorCode = (value: string) => value.trim().toUpperCase()
export const validDistributorCode = (value: string) => /^[A-Z0-9_-]{3,32}$/.test(value)
