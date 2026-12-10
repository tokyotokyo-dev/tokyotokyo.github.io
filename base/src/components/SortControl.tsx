import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ArrowDownUp, Check, ChevronDown } from 'lucide-react'

const options = [
  { value: 'default', label: 'По умолчанию' },
  { value: 'new', label: 'Сначала новинки' },
  { value: 'price-asc', label: 'Сначала дешевле' },
  { value: 'price-desc', label: 'Сначала дороже' },
] as const

export type SortValue = typeof options[number]['value']

export function SortControl({ value, onChange }: { value: SortValue; onChange: (value: SortValue) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const menuId = useId()
  const selectedIndex = options.findIndex(option => option.value === value)

  useEffect(() => {
    if (!open) return
    items.current[selectedIndex]?.focus()
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, selectedIndex])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.current.indexOf(document.activeElement as HTMLButtonElement)
    let next: number
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % options.length; break
      case 'ArrowUp': next = (index - 1 + options.length) % options.length; break
      case 'Home': next = 0; break
      case 'End': next = options.length - 1; break
      case 'Escape': event.preventDefault(); event.stopPropagation(); close(); return
      case 'Tab': close(); return
      default: return
    }
    event.preventDefault()
    items.current[next]?.focus()
  }

  return <div className="sort-control" ref={root} data-open={open || undefined} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button ref={trigger} type="button" className="sort-trigger glass" aria-label={`Сортировка товаров: ${options[selectedIndex].label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(current => !current)} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true) }
      if (event.key === 'Escape' && open) { event.preventDefault(); close() }
    }}><ArrowDownUp size={16} aria-hidden="true" /><span>{options[selectedIndex].label}</span><ChevronDown size={13} aria-hidden="true" /></button>
    {open && <div id={menuId} className="sort-menu glass" role="menu" aria-label="Сортировка товаров" onKeyDown={handleMenuKey}>
      {options.map((option, index) => <button key={option.value} ref={element => { items.current[index] = element }} type="button" role="menuitemradio" aria-checked={option.value === value} tabIndex={-1} onClick={() => { onChange(option.value); close() }}><span>{option.label}</span><Check size={17} aria-hidden="true" /></button>)}
    </div>}
  </div>
}
