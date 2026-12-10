import { createRoot } from 'react-dom/client'
import { useEffect, useMemo } from 'react'
import App from '../../base/src/App'
import { defaultSettings } from '../../base/src/data/settings'
import { telegram } from '../../base/src/lib/telegram'
import { DEFAULT_PREVIEW_NAME, usePreviewName } from './portfolio'
import '../../base/src/styles.css'
import './common.css'

const demoSettings = {
  ...defaultSettings,
  name: DEFAULT_PREVIEW_NAME,
  welcomeMessage: `Добро пожаловать в ${DEFAULT_PREVIEW_NAME}.`,
}

// The unbranded examples retain the store's API and all customer workflows.
// Only explicit ?demo=1 uses the existing sample catalogue and local settings.
const syncChrome = () => {
  const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground)
  const app = telegram()
  if (!app || !app.isVersionAtLeast('6.1')) return
  app.setHeaderColor(app.isVersionAtLeast('6.9') ? ground : 'bg_color')
  app.setBackgroundColor(ground)
  if (app.isVersionAtLeast('7.10')) app.setBottomBarColor?.(ground)
}

function ExampleApp() {
  const name = usePreviewName()
  const previewSettings = useMemo(() => ({ ...demoSettings, name, welcomeMessage: `Добро пожаловать в ${name}.` }), [name])
  useEffect(syncChrome, [])
  return <App storeName={name} showBrandArtwork={false} demoSettings={previewSettings} />
}

createRoot(document.getElementById('root')!).render(<ExampleApp />)
