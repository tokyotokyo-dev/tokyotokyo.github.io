import { useEffect, useState } from 'react'

export const DEFAULT_PREVIEW_NAME = 'Your name'
export const MAX_PREVIEW_NAME = 40

export function normalizePreviewName(value: string) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, MAX_PREVIEW_NAME) || DEFAULT_PREVIEW_NAME
}

export function getPreviewName() {
  return normalizePreviewName(new URLSearchParams(window.location.search).get('name') ?? '')
}

export function usePreviewName() {
  const [name, setName] = useState(getPreviewName)
  useEffect(() => {
    document.title = `${name} — mini-app`
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      if (event.data?.type === 'portfolio-preview-name' && typeof event.data.name === 'string') setName(normalizePreviewName(event.data.name))
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [name])
  return name
}
