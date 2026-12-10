import { createRoot } from 'react-dom/client'
import App from '../../../base/src/App'
import { usePreviewName } from '../../shared/portfolio'
import { useLocale } from '../../shared/preferences'
import { installLocalStore } from '../local-store'
import { storeVariants } from '../../variants.mjs'
import '../../../base/src/styles.css'
import '../../shared/common.css'
import '../../01-graphite/theme.css'
import '../../02-frost/theme.css'
import '../../03-editorial/theme.css'
import '../../04-industrial/theme.css'
import '../../05-bordeaux/theme.css'
import '../../06-sport/theme.css'
import '../../07-retro/theme.css'
import '../../08-forest/theme.css'
import '../../09-blueprint/theme.css'
import '../../10-atelier/theme.css'

installLocalStore()

function applyStyle(value: string) {
  const style = storeVariants.find(variant => variant.id === value)?.id ?? 'graphite'
  document.documentElement.dataset.style = style
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--ground').trim())
  const computed = getComputedStyle(document.documentElement)
  const colors = Object.fromEntries(['ground', 'surface', 'ink', 'muted', 'line'].map(name => [name, computed.getPropertyValue(`--${name}`).trim()]))
  window.parent.postMessage({ type: 'portfolio-preview-colors', colors }, location.origin)
}
applyStyle(new URLSearchParams(location.search).get('style') ?? 'graphite')
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== window.parent) return
  if (event.data?.type === 'portfolio-preview-style' && typeof event.data.style === 'string') applyStyle(event.data.style)
})

function StoreView() {
  useLocale()
  const name = usePreviewName()
  return <App storeName={name} showBrandArtwork={false} initialAdminOpen={new URLSearchParams(location.search).get('mode') !== 'customer'} />
}
createRoot(document.getElementById('root')!).render(<StoreView />)
