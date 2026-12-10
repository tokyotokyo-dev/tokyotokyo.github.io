export const SIZE = 32
export const MAX_LAYERS = 8
export const STORAGE_KEY = 'pixels:v1'
export type Pixel = string | null
export type Tool = 'pencil' | 'eraser' | 'fill' | 'eyedropper'
export type Template = 'cat' | 'ghost' | 'ship' | 'empty'
export type Layer = { id: string; name: string; nameIsAutomatic?: boolean; visible: boolean; pixels: Pixel[] }
export type Drawing = { version: 1; name: string; nameIsAutomatic?: boolean; activeId: string; layers: Layer[] }
export type Point = { x: number; y: number }
export const PALETTE = ['#26313d', '#ffffff', '#b7c4cf', '#e1eaf0', '#2867db', '#8dbaff', '#49a88c', '#b6dfad', '#f0ba54', '#f8e4a0', '#df718b', '#f8b7c8']
export const templateNames: Record<Template, string> = { cat: 'Кот', ghost: 'Привидение', ship: 'Ракета', empty: 'Пустой холст' }

export function blankLayer(name: string, nameIsAutomatic = false): Layer {
  return { id: crypto.randomUUID(), name, nameIsAutomatic, visible: true, pixels: Array<Pixel>(SIZE * SIZE).fill(null) }
}
export function cloneDrawing(value: Drawing): Drawing {
  return { ...value, layers: value.layers.map(layer => ({ ...layer, pixels: [...layer.pixels] })) }
}
export function validDrawing(value: unknown): value is Drawing {
  if (!value || typeof value !== 'object') return false
  const d = value as Partial<Drawing>
  if (d.version !== 1 || typeof d.name !== 'string' || d.name.length > 60 || (d.nameIsAutomatic !== undefined && typeof d.nameIsAutomatic !== 'boolean') || typeof d.activeId !== 'string' || !Array.isArray(d.layers) || d.layers.length < 1 || d.layers.length > MAX_LAYERS) return false
  const ids = new Set<string>()
  for (const entry of d.layers) {
    if (!entry || typeof entry !== 'object') return false
    const l = entry as Partial<Layer>
    if (typeof l.id !== 'string' || l.id.length > 80 || ids.has(l.id) || typeof l.name !== 'string' || l.name.length > 40 || (l.nameIsAutomatic !== undefined && typeof l.nameIsAutomatic !== 'boolean') || typeof l.visible !== 'boolean' || !Array.isArray(l.pixels) || l.pixels.length !== SIZE * SIZE || !l.pixels.every(p => p === null || (typeof p === 'string' && /^#[\da-f]{6}$/i.test(p)))) return false
    ids.add(l.id)
  }
  return ids.has(d.activeId)
}
export function composite(layers: Layer[]): Pixel[] {
  const result = Array<Pixel>(SIZE * SIZE).fill(null)
  for (const layer of layers) if (layer.visible) for (let i = 0; i < result.length; i++) if (layer.pixels[i]) result[i] = layer.pixels[i]
  return result
}
export function mirrored(point: Point, horizontal: boolean, vertical: boolean): Point[] {
  const points = [point]
  if (horizontal) points.push({ x: SIZE - 1 - point.x, y: point.y })
  if (vertical) for (const p of [...points]) points.push({ x: p.x, y: SIZE - 1 - p.y })
  return points
}
export function line(from: Point, to: Point): Point[] {
  const result: Point[] = []
  let { x, y } = from
  const dx = Math.abs(to.x - x), sx = x < to.x ? 1 : -1
  const dy = -Math.abs(to.y - y), sy = y < to.y ? 1 : -1
  let error = dx + dy
  for (;;) {
    result.push({ x, y })
    if (x === to.x && y === to.y) break
    const e = 2 * error
    if (e >= dy) { error += dy; x += sx }
    if (e <= dx) { error += dx; y += sy }
  }
  return result
}
export function flood(pixels: Pixel[], start: Point, color: Pixel) {
  const target = pixels[start.y * SIZE + start.x]
  if (target === color) return
  const stack = [start.y * SIZE + start.x]
  pixels[stack[0]] = color
  while (stack.length) {
    const i = stack.pop()!
    const x = i % SIZE, y = Math.floor(i / SIZE)
    const neighbors = [x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1, y > 0 ? i - SIZE : -1, y < SIZE - 1 ? i + SIZE : -1]
    for (const n of neighbors) if (n >= 0 && pixels[n] === target) { pixels[n] = color; stack.push(n) }
  }
}
export function paint(drawing: Drawing, from: Point, to: Point, tool: Tool, color: string, horizontal: boolean, vertical: boolean) {
  const layer = drawing.layers.find(l => l.id === drawing.activeId)
  if (!layer?.visible) return
  for (const p of line(from, to)) for (const m of mirrored(p, horizontal, vertical)) {
    if (tool === 'fill') flood(layer.pixels, m, color)
    else layer.pixels[m.y * SIZE + m.x] = tool === 'eraser' ? null : color
  }
}
export function makeTemplate(kind: Template): Drawing {
  const layers = [blankLayer('Контур', true), blankLayer('Цвет', true), blankLayer('Детали', true)]
  const put = (layer: number, x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) layers[layer].pixels[y * SIZE + x] = c
  }
  const rect = (layer: number, x: number, y: number, w: number, h: number, c: string) => {
    for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) put(layer, px, py, c)
  }
  const shape = (rows: string[], startX: number, startY: number, fill: string) => {
    const occupied = new Set<number>()
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') occupied.add((y + startY) * SIZE + x + startX) }))
    for (const i of occupied) {
      put(0, i % SIZE, Math.floor(i / SIZE), '#26313d')
      if ([i - 1, i + 1, i - SIZE, i + SIZE].every(n => occupied.has(n))) put(1, i % SIZE, Math.floor(i / SIZE), fill)
    }
  }
  if (kind === 'cat') {
    shape([
      '..##............##....', '..###..........###....', '..####........####....', '..#####......#####....',
      '..################....', '.##################...', '.##################...', '.##################...',
      '.##################...', '.##################...', '..################....', '...##############.....',
      '....############......', '....############......', '....############...##.', '....############...##.',
      '....############...##.', '....############..###.', '....################..', '....################..',
      '...################...', '...######..######.....', '...######..######.....',
    ], 5, 4, '#e1eaf0')
    rect(2, 8, 7, 2, 2, '#f8b7c8'); rect(2, 20, 7, 2, 2, '#f8b7c8')
    rect(2, 10, 12, 2, 2, '#26313d'); rect(2, 18, 12, 2, 2, '#26313d')
    rect(2, 14, 14, 2, 1, '#df718b'); put(2, 14, 15, '#26313d'); put(2, 13, 16, '#26313d'); put(2, 15, 16, '#26313d')
    rect(2, 8, 15, 2, 1, '#f8b7c8'); rect(2, 20, 15, 2, 1, '#f8b7c8')
    rect(2, 10, 18, 11, 2, '#2867db'); rect(2, 16, 20, 3, 2, '#2867db'); rect(2, 16, 22, 2, 1, '#2867db')
    rect(2, 11, 24, 1, 2, '#b7c4cf'); rect(2, 20, 24, 1, 2, '#b7c4cf')
  } else if (kind === 'ghost') {
    shape([
      '......######......', '....##########....', '...############...', '..##############..', '.################.',
      '.################.', '##################', '##################', '##################', '##################',
      '##################', '##################', '##################', '##################', '##################',
      '##################', '##################', '#######....#######', '.#####......#####.', '..###........###..',
    ], 7, 6, '#ffffff')
    rect(2, 12, 13, 2, 3, '#26313d'); rect(2, 19, 13, 2, 3, '#26313d')
    rect(2, 10, 17, 3, 1, '#f8b7c8'); rect(2, 20, 17, 3, 1, '#f8b7c8'); rect(2, 16, 17, 1, 2, '#26313d')
    rect(2, 8, 22, 2, 2, '#e1eaf0'); rect(2, 23, 22, 1, 2, '#e1eaf0')
  } else if (kind === 'ship') {
    shape([
      '........##........', '.......####.......', '......######......', '.....########.....', '.....########.....',
      '....##########....', '....##########....', '....##########....', '....##########....', '....##########....',
      '....##########....', '...############...', '..##############..', '.################.', '##################',
      '######......######', '#####........#####', '####..........####',
    ], 7, 3, '#e1eaf0')
    rect(2, 14, 10, 4, 4, '#26313d'); rect(2, 15, 10, 2, 1, '#26313d'); rect(2, 15, 11, 2, 2, '#8dbaff')
    rect(2, 14, 5, 4, 2, '#2867db'); rect(2, 12, 16, 8, 2, '#2867db')
    rect(2, 13, 21, 6, 3, '#f0ba54'); rect(2, 14, 24, 4, 3, '#f0ba54'); rect(2, 15, 21, 2, 4, '#f8e4a0'); rect(2, 15, 27, 2, 2, '#df718b')
  }
  return { version: 1, name: templateNames[kind], nameIsAutomatic: true, activeId: layers[2].id, layers }
}
export function renderPixels(canvas: HTMLCanvasElement, pixels: Pixel[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = false
  const scale = canvas.width / SIZE
  for (let i = 0; i < pixels.length; i++) if (pixels[i]) {
    ctx.fillStyle = pixels[i]!
    ctx.fillRect((i % SIZE) * scale, Math.floor(i / SIZE) * scale, scale, scale)
  }
}
export async function exportDrawing(drawing: Drawing, format: 'png' | 'webp'): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 512
  renderPixels(canvas, composite(drawing.layers))
  const type = format === 'png' ? 'image/png' : 'image/webp'
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 1))
  if (!blob || blob.type !== type) throw new Error('Этот браузер не поддерживает выбранный формат. Попробуйте PNG.')
  return blob
}
