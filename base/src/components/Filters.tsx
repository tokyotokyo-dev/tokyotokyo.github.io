import { useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import type { Product } from '../data/catalog'

export type FiltersValue = { size: string; maxPrice: number; onlyNew: boolean; onlySale: boolean }
export const initialFilters: FiltersValue = { size: '', maxPrice: 20000, onlyNew: false, onlySale: false }
export const countFilters = (f: FiltersValue) => Number(!!f.size) + Number(f.maxPrice < 20000) + Number(f.onlyNew) + Number(f.onlySale)
export const matchesFilters = (p: Product, f: FiltersValue) => (!f.size || (p.sizes.includes(f.size) && !p.unavailableSizes?.includes(f.size))) && (f.maxPrice >= 20000 || p.price <= f.maxPrice) && (!f.onlyNew || p.isNew) && (!f.onlySale || !!p.oldPrice)

export function Filters({ value, products, onApply }: { value: FiltersValue; products: Product[]; onApply: (value: FiltersValue) => void }) {
  const [draft, setDraft] = useState(value)
  const count = products.filter(p => matchesFilters(p, draft)).length
  const sizes = [...new Set(products.flatMap(product => product.sizes))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }))
  return <div className="filters-content">
    <h2>Фильтры</h2>
    {sizes.length > 0 && <fieldset className="choice-group"><legend>Размер</legend><div className="size-options">{sizes.map(s => <button key={s} data-localize={false} className={draft.size === s ? 'selected' : ''} aria-pressed={draft.size === s} onClick={() => setDraft({ ...draft, size: draft.size === s ? '' : s })}>{s}</button>)}</div></fieldset>}
    <label className="range-label" htmlFor="max-price">Цена до <strong>{draft.maxPrice >= 20000 ? 'Без ограничения' : `${new Intl.NumberFormat('ru-RU').format(draft.maxPrice)} ₽`}</strong></label>
    <input id="max-price" className="price-range" type="range" min="2000" max="20000" step="500" value={draft.maxPrice} onChange={e => setDraft({ ...draft, maxPrice: Number(e.target.value) })} />
    <div className="range-endpoints"><span>2 000 ₽</span><span>20 000 ₽</span></div>
    <label className="checkbox-row"><span>Только новинки</span><input type="checkbox" checked={draft.onlyNew} onChange={e => setDraft({ ...draft, onlyNew: e.target.checked })} /><span className="custom-checkbox"><Check size={15} /></span></label>
    <label className="checkbox-row"><span>Со скидкой</span><input type="checkbox" checked={draft.onlySale} onChange={e => setDraft({ ...draft, onlySale: e.target.checked })} /><span className="custom-checkbox"><Check size={15} /></span></label>
    <div className="filter-actions"><button className="text-link" onClick={() => setDraft(initialFilters)}>Сбросить</button><button className="primary-button" onClick={() => onApply(draft)}>Показать товары{count === 0 && ' · 0'}<ArrowRight size={18} /></button></div>
  </div>
}
