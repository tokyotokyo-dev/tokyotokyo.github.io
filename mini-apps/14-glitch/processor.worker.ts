import { paintOverlays, processPixels, type Settings } from './effects'

type Message = { type: 'source'; pixels: ImageData } | { type: 'render'; settings: Settings; revision: number }
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Message>) => void) | null
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}
let source: ImageData | null = null

scope.onmessage = event => {
  if (event.data.type === 'source') { source = event.data.pixels; return }
  const { settings, revision } = event.data
  if (!source) return
  try {
    let pixels = processPixels(source, settings)
    if (settings.matrix > 0 || settings.date) {
      const surface = new OffscreenCanvas(source.width, source.height)
      const context = surface.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      context.putImageData(pixels, 0, 0)
      paintOverlays(context, source.width, source.height, settings)
      pixels = context.getImageData(0, 0, source.width, source.height)
    }
    scope.postMessage({ type: 'result', pixels, revision }, [pixels.data.buffer])
  } catch {
    scope.postMessage({ type: 'error', revision })
  }
}
