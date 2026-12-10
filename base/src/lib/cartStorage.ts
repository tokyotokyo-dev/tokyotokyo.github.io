import { cartKey } from '../data/catalog'
import type { CartItem } from '../data/catalog'
import type { Order } from '../data/orders'
import { cleanCart, persist } from './storage'

export type CartSnapshot = { items: CartItem[]; lineIds: Record<string, string> }
type CartState = CartSnapshot & { appliedOrders: string[]; attempts: Record<string, CartSnapshot> }
type Change = { state: CartState; saved: boolean; durable: boolean; error?: string }
const empty = (): CartState => ({ items: [], lineIds: {}, appliedOrders: [], attempts: {} })
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
function readSnapshot(value: unknown): CartSnapshot | null {
  if (!record(value) || !Array.isArray(value.items) || !record(value.lineIds)) return null
  const items = cleanCart(value.items)
  const lineIds: Record<string, string> = {}
  for (const item of items) {
    const id = value.lineIds[cartKey(item)]
    if (typeof id !== 'string' || !id || id.length > 128) return null
    lineIds[cartKey(item)] = id
  }
  return { items, lineIds }
}

// Each mutation reads the latest shared value. localStorage has no compare-and-swap:
// simultaneous writes in separate windows can still race. Storage events never write back.
export class CartStorage {
  readonly key: string
  readonly metadataKey: string
  private state = empty()
  private raw: string | null = null
  private metadataRaw: string | null = null
  private unsaved = false
  private durable = false
  private readable = false
  private pendingReceipts = new Map<string, CartSnapshot>()

  constructor(demo = false) {
    this.key = demo ? 'demo-cart' : 'cart'
    this.metadataKey = `${this.key}-state`
  }

  read(): CartState {
    try {
      const raw = localStorage.getItem(`forma:${this.key}`)
      const metadataRaw = localStorage.getItem(`forma:${this.metadataKey}`)
      this.readable = true
      if (this.unsaved && raw === this.raw && metadataRaw === this.metadataRaw) return this.state
      let value: unknown
      try { value = JSON.parse(raw ?? '[]') } catch { value = [] }
      let items = cleanCart(value)
      let metadata: unknown
      try { metadata = JSON.parse(metadataRaw ?? 'null') } catch { metadata = null }
      const data = record(metadata) ? metadata : {}
      // A committed envelope can precede its compatible array mirror. Only
      // recover while that mirror still equals this transition's exact old value.
      if (record(data.pendingTransition) && data.pendingTransition.previousCart === raw && typeof data.cart === 'string') {
        try {
          const recovered = readSnapshot({ items: JSON.parse(data.cart), lineIds: data.lineIds })
          if (recovered && JSON.stringify(recovered.items) === data.cart) items = recovered.items
        } catch { /* Malformed transition data cannot replace the legacy array. */ }
      }
      const serialized = JSON.stringify(items)
      const matching = data.cart === serialized && record(data.lineIds) ? data.lineIds : {}
      const previous = JSON.stringify(this.state.items) === serialized ? this.state.lineIds : {}
      let lineIds = Object.fromEntries(items.map(item => {
        const key = cartKey(item), id = matching[key]
        return [key, typeof id === 'string' && id.length > 0 && id.length <= 128 ? id : previous[key] ?? crypto.randomUUID()]
      }))
      const storedOrders = new Set(Array.isArray(data.appliedOrders) ? data.appliedOrders.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128) : [])
      // Rebase a memory-only receipt onto a freshly observed cart exactly once.
      // The generation guard keeps purchases added after removal untouched.
      for (const [id, receipt] of this.pendingReceipts) {
        if (storedOrders.has(id)) this.pendingReceipts.delete(id)
        else items = this.subtract(items, lineIds, receipt)
      }
      lineIds = Object.fromEntries(items.map(item => [cartKey(item), lineIds[cartKey(item)]]))
      const appliedOrders = [...new Set([...this.state.appliedOrders, ...storedOrders])]
      const attempts: Record<string, CartSnapshot> = record(data.attempts) ? {} : { ...this.state.attempts }
      if (record(data.attempts)) for (const [id, snapshot] of Object.entries(data.attempts)) {
        if (id.length > 128) continue
        const parsed = readSnapshot(snapshot)
        if (parsed) attempts[id] = parsed
      }
      this.raw = raw
      this.metadataRaw = metadataRaw
      const currentCart = JSON.stringify(items)
      const storedSnapshot = data.cart === currentCart ? readSnapshot({ items, lineIds: data.lineIds }) : null
      this.durable = !!storedSnapshot && JSON.stringify(storedSnapshot.lineIds) === JSON.stringify(lineIds)
        && appliedOrders.every(id => storedOrders.has(id)) && record(data.attempts)
      this.unsaved = !this.durable || raw !== currentCart
      return this.state = { items, lineIds, appliedOrders, attempts }
    } catch { this.readable = false; return this.state }
  }

  private readForMutation(): CartState | null {
    this.read()
    // A transient failure may recover immediately, but the action must then be
    // calculated from that fresh read, never from the display fallback.
    if (!this.readable) this.read()
    return this.readable ? this.state : null
  }

  private unreadable(): Change {
    return { state: this.state, saved: false, durable: false, error: 'Не удалось прочитать корзину. Повторите действие.' }
  }

  save(state: CartState): Change {
    // Includes mount's save(read()): a failed display read is not a write basis.
    if (!this.readable) return this.unreadable()
    const attempts = Object.fromEntries(Object.entries(state.attempts).flatMap(([id, snapshot]) => {
      const parsed = readSnapshot(snapshot)
      return parsed ? [[id, parsed]] : []
    }))
    state = { ...state, attempts }
    this.state = state
    let previousCart = this.raw
    try {
      previousCart = localStorage.getItem(`forma:${this.key}`)
      const metadataRaw = localStorage.getItem(`forma:${this.metadataKey}`)
      this.raw = previousCart
      this.metadataRaw = metadataRaw
    } catch {
      // Without a readable predecessor the transition may not be recoverable.
      this.durable = false
      this.unsaved = true
      this.readable = false
      return { state, saved: false, durable: false }
    }
    const metadata = { cart: JSON.stringify(state.items), lineIds: state.lineIds, appliedOrders: state.appliedOrders, attempts }
    const transition = { ...metadata, pendingTransition: { previousCart } }
    const transitionRaw = JSON.stringify(transition)
    // Commit both the receipt ledger and a recoverable next cart in one value.
    // Only a read-back-confirmed envelope can release an exact pending checkout.
    persist(this.metadataKey, transition)
    let durable = false
    try {
      this.metadataRaw = localStorage.getItem(`forma:${this.metadataKey}`)
      durable = this.metadataRaw === transitionRaw
    } catch { /* A successful setter alone does not confirm the commit. */ }
    let saved = durable && persist(this.key, state.items)
    try {
      this.raw = localStorage.getItem(`forma:${this.key}`)
      saved = saved && this.raw === metadata.cart
    } catch { saved = false }
    if (saved) {
      // Completed transitions must not override later legacy/direct array edits.
      persist(this.metadataKey, metadata)
      try {
        this.metadataRaw = localStorage.getItem(`forma:${this.metadataKey}`)
        durable = this.metadataRaw === JSON.stringify(metadata) || this.metadataRaw === transitionRaw
      } catch { durable = false }
    }
    saved = saved && durable
    this.durable = durable
    this.unsaved = !saved
    if (durable) for (const id of state.appliedOrders) this.pendingReceipts.delete(id)
    return { state, saved, durable }
  }

  rememberAttempt(requestId: string, snapshot: CartSnapshot): boolean {
    const state = this.readForMutation()
    if (!state) return false
    // Never replace the original generation on an exact retry. Retry a failed
    // durable write so restoring storage access can unblock this same requestId.
    if (Object.hasOwn(state.attempts, requestId)) return this.durable || this.save(state).durable
    const parsed = readSnapshot(snapshot)
    return !!parsed && this.save({ ...state, attempts: { ...state.attempts, [requestId]: parsed } }).durable
  }

  snapshotFor(requestId: string): CartSnapshot | undefined { return this.read().attempts[requestId] }

  forgetAttempt(requestId: string): boolean {
    const state = this.readForMutation()
    if (!state) return false
    if (!Object.hasOwn(state.attempts, requestId)) return this.durable || this.save(state).durable
    const attempts = { ...state.attempts }
    delete attempts[requestId]
    return this.save({ ...state, attempts }).durable
  }

  add(item: CartItem): Change {
    const state = this.readForMutation(), key = cartKey(item)
    if (!state) return this.unreadable()
    const found = state.items.find(line => cartKey(line) === key)
    if (found && found.quantity >= 10) return { state, saved: !this.unsaved, durable: this.durable, error: 'В корзине уже 10 товаров этого размера и цвета.' }
    if (!found && state.items.length >= 100) return { state, saved: !this.unsaved, durable: this.durable, error: 'В корзине может быть до 100 разных позиций. Удалите лишние.' }
    return this.save({ ...state, items: found ? state.items.map(line => cartKey(line) === key ? { ...line, quantity: line.quantity + 1 } : line) : [...state.items, item], lineIds: found ? state.lineIds : { ...state.lineIds, [key]: crypto.randomUUID() } })
  }

  changeQuantity(item: CartItem, delta: number): Change {
    const state = this.readForMutation(), key = cartKey(item)
    if (!state) return this.unreadable()
    return this.replace(state, state.items.map(line => cartKey(line) === key ? { ...line, quantity: Math.min(10, line.quantity + delta) } : line).filter(line => line.quantity > 0))
  }

  remove(item: CartItem): Change {
    const state = this.readForMutation()
    if (!state) return this.unreadable()
    return this.replace(state, state.items.filter(line => cartKey(line) !== cartKey(item)))
  }

  applyOrder(order: Order, snapshot: CartSnapshot, requestId?: string): Change {
    const state = this.readForMutation()
    // Checkout retains its exact body until a later coordinator retry can read
    // current storage. Do not acknowledge or subtract against a display fallback.
    if (!state) return this.unreadable()
    const attempts = { ...state.attempts }
    if (requestId) delete attempts[requestId]
    if (state.appliedOrders.includes(order.id)) return !this.durable || (requestId && Object.hasOwn(state.attempts, requestId))
      ? this.save({ ...state, attempts }) : { state, saved: !this.unsaved, durable: true }
    const receipt = { items: order.items.map(({ productId, size, color, quantity }) => ({ productId, size, color, quantity })), lineIds: { ...snapshot.lineIds } }
    this.pendingReceipts.set(order.id, receipt)
    const items = this.subtract(state.items, state.lineIds, receipt)
    return this.replace({ ...state, attempts, appliedOrders: [...state.appliedOrders, order.id] }, items)
  }

  private subtract(items: CartItem[], lineIds: Record<string, string>, receipt: CartSnapshot): CartItem[] {
    return items.flatMap(item => {
      const key = cartKey(item)
      const ordered = receipt.items.find(line => cartKey(line) === key)
      if (!ordered || lineIds[key] !== receipt.lineIds[key]) return [item]
      const quantity = Math.max(0, item.quantity - ordered.quantity)
      return quantity ? [{ ...item, quantity }] : []
    })
  }

  private replace(state: CartState, items: CartItem[]): Change {
    return this.save({ ...state, items, lineIds: Object.fromEntries(items.map(item => [cartKey(item), state.lineIds[cartKey(item)]])) })
  }
}
