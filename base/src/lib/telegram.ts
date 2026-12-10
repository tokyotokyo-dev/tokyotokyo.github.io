type Insets = { top: number; right: number; bottom: number; left: number }
type TelegramApp = {
  initData: string
  initDataUnsafe?: { user?: { first_name: string } }
  version: string
  platform: string
  safeAreaInset?: Insets
  contentSafeAreaInset?: Insets
  ready: () => void
  expand: () => void
  isFullscreen?: boolean
  requestFullscreen?: () => void
  isVersionAtLeast: (version: string) => boolean
  setHeaderColor: (color: string) => void
  setBackgroundColor: (color: string) => void
  setBottomBarColor?: (color: string) => void
  onEvent: (event: string, callback: () => void) => void
  offEvent: (event: string, callback: () => void) => void
  BackButton: { show: () => void; hide: () => void; onClick: (cb: () => void) => void; offClick: (cb: () => void) => void }
  HapticFeedback?: { impactOccurred: (style: 'light' | 'soft') => void; selectionChanged: () => void }
}

declare global { interface Window { Telegram?: { WebApp?: TelegramApp } } }

const fullscreenRequested = new WeakSet<TelegramApp>()
const desktopPlatforms = new Set(['tdesktop', 'macos', 'unigram'])

export function telegram() {
  const app = window.Telegram?.WebApp
  // Keyboard/inline launches may have no initData. This detects the bridge, not authentication.
  return app && (app.initData || app.platform !== 'unknown') ? app : undefined
}

export function initTelegram() {
  const app = telegram()
  if (!app) return () => {}
  app.expand()
  if (app.isVersionAtLeast('6.1')) {
    app.setHeaderColor(app.isVersionAtLeast('6.9') ? '#09080d' : 'bg_color')
    app.setBackgroundColor('#09080d')
  }
  if (app.isVersionAtLeast('7.10')) app.setBottomBarColor?.('#09080d')
  const updateInsets = () => {
    document.documentElement.toggleAttribute('data-telegram-desktop-fullscreen', desktopPlatforms.has(app.platform) && app.isFullscreen === true)
    for (const edge of ['top', 'right', 'bottom', 'left'] as const) {
      // Telegram's content inset starts inside the device safe area.
      document.documentElement.style.setProperty(`--app-safe-${edge}`, `${(app.safeAreaInset?.[edge] ?? 0) + (app.contentSafeAreaInset?.[edge] ?? 0)}px`)
    }
  }
  updateInsets()
  if (app.isVersionAtLeast('8.0')) {
    app.onEvent('safeAreaChanged', updateInsets)
    app.onEvent('contentSafeAreaChanged', updateInsets)
    app.onEvent('fullscreenChanged', updateInsets)
  }
  app.ready()
  if (desktopPlatforms.has(app.platform) && app.isVersionAtLeast('8.0')
    && app.requestFullscreen && !app.isFullscreen && !fullscreenRequested.has(app)) {
    fullscreenRequested.add(app)
    // Telegram owns the native window. Unsupported clients keep the expanded view.
    // Request once: leaving fullscreen is the user's choice, not a reason to re-enter.
    try { app.requestFullscreen() } catch { /* Older client bridges may reject it. */ }
  }
  return () => {
    if (app.isVersionAtLeast('8.0')) {
      app.offEvent('safeAreaChanged', updateInsets)
      app.offEvent('contentSafeAreaChanged', updateInsets)
      app.offEvent('fullscreenChanged', updateInsets)
    }
    document.documentElement.removeAttribute('data-telegram-desktop-fullscreen')
  }
}

export function haptic() {
  const app = telegram()
  if (app?.isVersionAtLeast('6.1')) app.HapticFeedback?.selectionChanged()
}
