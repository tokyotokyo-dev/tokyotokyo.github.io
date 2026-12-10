import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export function Sheet({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const press = useRef<{ id: number; outside: boolean } | null>(null)
  const backdropClick = useRef(false)
  useEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    const measure = () => {
      const rect = dialog.getBoundingClientRect()
      // Insets are viewport-relative. Only the part extending into this
      // dialog's own content box needs padding (not the full desktop inset).
      dialog.style.setProperty('--sheet-offset-left', `${rect.left + dialog.clientLeft}px`)
      dialog.style.setProperty('--sheet-offset-right', `${innerWidth - rect.left - dialog.clientLeft - dialog.clientWidth}px`)
    }
    const cancelPress = () => { press.current = null; backdropClick.current = false }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(dialog)
    window.addEventListener('resize', measure)
    window.addEventListener('blur', cancelPress)
    dialog.addEventListener('animationend', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('blur', cancelPress)
      dialog.removeEventListener('animationend', measure)
      dialog.close()
      document.body.style.overflow = originalOverflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog ref={ref} className={`sheet ${wide ? 'sheet-wide' : ''}`} aria-label={title} onCancel={event => { event.preventDefault(); onClose() }} onPointerDownCapture={event => {
      backdropClick.current = false
      press.current = event.isPrimary && event.button === 0 ? { id: event.pointerId, outside: outside(event.currentTarget, event.clientX, event.clientY) } : null
    }} onPointerUpCapture={event => {
      backdropClick.current = press.current?.id === event.pointerId && press.current.outside && outside(event.currentTarget, event.clientX, event.clientY)
      press.current = null
    }} onPointerCancel={() => { press.current = null; backdropClick.current = false }} onClick={event => {
      const dismiss = backdropClick.current && event.detail > 0 && event.target === event.currentTarget && outside(event.currentTarget, event.clientX, event.clientY)
      backdropClick.current = false
      if (dismiss) onClose()
    }}>
      <div className="sheet-inner">
        <div className="sheet-handle" />
        <div className="sheet-top"><span>{title}</span><button className="icon-button glass" aria-label="Закрыть" onClick={onClose}><X size={20} /></button></div>
        {children}
      </div>
    </dialog>
  )
}

function outside(dialog: HTMLDialogElement, x: number, y: number) {
  const rect = dialog.getBoundingClientRect()
  return x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom
}
