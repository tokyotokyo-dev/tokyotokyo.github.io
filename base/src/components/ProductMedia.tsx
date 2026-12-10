import { useState } from 'react'
import { Footprints } from 'lucide-react'

export function ProductMedia({ image, name, eager = false, action }: { image: string; name: string; eager?: boolean; action?: string }) {
  const [failedSource, setFailedSource] = useState('')
  if (!image || failedSource === image) return <span className="product-placeholder">{action && <span className="sr-only">{action}. </span>}<Footprints size={38} strokeWidth={1} aria-hidden="true" /><span>{image ? 'Фото недоступно' : 'Нет фото'}</span></span>
  return <img src={image} alt={action ?? name} data-localize={action ? undefined : false} loading={eager ? 'eager' : 'lazy'} width="600" height="750" onError={() => setFailedSource(image)} />
}
