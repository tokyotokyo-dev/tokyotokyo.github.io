export type Settings = {
  rgb: number
  direction: number
  grain: number
  scanlines: number
  warp: number
  date: boolean
  dateValue: string
  pixel: number
  matrix: number
  opacity: number
}

export const CLEAN: Settings = {
  rgb: 0, direction: 0, grain: 0, scanlines: 0, warp: 0,
  date: false, dateValue: '1998-10-24', pixel: 1, matrix: 0, opacity: 45,
}

export const PRESETS: { id: string; name: string; settings: Settings }[] = [
  { id: 'original', name: 'Оригинал', settings: { ...CLEAN } },
  { id: 'rgb', name: 'RGB', settings: { ...CLEAN, rgb: 6, direction: 0 } },
  { id: 'vhs', name: 'VHS', settings: { ...CLEAN, rgb: 4, grain: 24, scanlines: 35, warp: 24, date: true } },
  { id: 'pixel', name: 'Пиксели', settings: { ...CLEAN, pixel: 16 } },
  { id: 'matrix', name: 'Матрица', settings: { ...CLEAN, matrix: 55, opacity: 65 } },
  { id: 'mix', name: 'Микс', settings: { ...CLEAN, rgb: 12, direction: 15, grain: 15, scanlines: 20, warp: 20, pixel: 3, matrix: 12, opacity: 45 } },
]

function noise(value: number) {
  let n = value | 0
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

/** Deterministic effects: repeated settings reproduce identical pixels and exports. */
export function processPixels(source: ImageData, settings: Settings): ImageData {
  const { width, height, data } = source
  const result = new ImageData(width, height)
  const out = result.data
  const cell = Math.max(1, Math.round(settings.pixel))
  const angle = settings.direction * Math.PI / 180
  const dx = Math.round(Math.cos(angle) * settings.rgb)
  const dy = Math.round(Math.sin(angle) * settings.rgb)
  const period = Math.max(3, Math.round(height / 250))
  const grain = settings.grain * 0.65
  const dark = settings.scanlines / 100 * 0.6
  const maxWarp = settings.warp / 100 * width * 0.045
  const pixelX = (x: number) => Math.min(width - 1, Math.max(0, cell > 1 ? Math.floor(x / cell) * cell + Math.floor(cell / 2) : x))
  const pixelY = (y: number) => Math.min(height - 1, Math.max(0, cell > 1 ? Math.floor(y / cell) * cell + Math.floor(cell / 2) : y))

  for (let y = 0; y < height; y++) {
    const stripe = y % period === 0 ? 1 - dark : 1
    const warp = Math.round(maxWarp * (Math.sin(y * 0.021) * 0.25 + (noise(Math.floor(y / Math.max(1, height / 44)) + 51) > 0.83 ? Math.sin(y * 0.008 + 4) : 0)))
    const sy = pixelY(y)
    const ry = pixelY(y - dy)
    const by = pixelY(y + dy)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const sx = x - warp
      const center = (sy * width + pixelX(sx)) * 4
      const red = (ry * width + pixelX(sx - dx)) * 4
      const blue = (by * width + pixelX(sx + dx)) * 4
      const grainValue = grain ? (noise(i + 1729) - 0.5) * grain : 0
      out[i] = data[red] * stripe + grainValue
      out[i + 1] = data[center + 1] * stripe + grainValue
      out[i + 2] = data[blue + 2] * stripe + grainValue
      out[i + 3] = data[center + 3]
    }
  }
  return result
}

/** Canvas overlays are part of the image itself, including downloaded files. */
export function paintOverlays(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, width: number, height: number, settings: Settings) {
  if (settings.matrix > 0 && settings.opacity > 0) {
    const size = Math.max(14, Math.round(width / 72))
    const glyphs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ:<>/{}'
    context.save()
    context.font = `600 ${size}px monospace`
    context.textBaseline = 'top'
    const cols = Math.ceil(width / size)
    const rows = Math.ceil(height / (size * 1.3))
    for (let col = 0; col < cols; col++) {
      const head = Math.floor(noise(col + 3041) * rows)
      for (let row = 0; row < rows; row++) {
        if (noise(col * 391 + row * 13 + 81) > settings.matrix / 100) continue
        const lead = (row + rows - head) % rows
        context.globalAlpha = settings.opacity / 100 * (0.35 + 0.65 * (1 - lead / rows))
        context.fillStyle = lead < 2 ? '#dbffe6' : '#32f276'
        context.fillText(glyphs[Math.floor(noise(col * 1081 + row + 23) * glyphs.length) % glyphs.length], col * size, row * size * 1.3)
      }
    }
    context.restore()
  }
  if (settings.date) {
    const value = /^\d{4}-\d{2}-\d{2}$/.test(settings.dateValue) ? settings.dateValue.replaceAll('-', '.') : '1998.10.24'
    const size = Math.max(14, Math.round(width / 40))
    context.save()
    context.font = `600 ${size}px monospace`
    context.textBaseline = 'bottom'
    context.textAlign = 'right'
    context.lineWidth = Math.max(2, size / 10)
    context.strokeStyle = '#212019'
    context.fillStyle = '#fff5cf'
    context.strokeText(value, width - size, height - size)
    context.fillText(value, width - size, height - size)
    context.restore()
  }
}
