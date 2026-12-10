export const EMPTY = 0
export const SAND = 1
export const WATER = 2
export const FIRE = 3
export const ACID = 4
export const POWDER = 5
export const WALL = 6
export const STEAM = 7
export type Material = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Preset = 'hourglass' | 'watergate' | 'powderchain' | 'empty'

export const MATERIALS: { id: Material; key: string; name: string; color: string; description: string }[] = [
  { id: SAND, key: 'sand', name: 'Песок', color: '#f2c968', description: 'Осыпается и опускается сквозь воду.' },
  { id: WATER, key: 'water', name: 'Вода', color: '#4b9fff', description: 'Растекается, тушит огонь и образует пар.' },
  { id: FIRE, key: 'fire', name: 'Огонь', color: '#ff7548', description: 'Поднимается и поджигает порох.' },
  { id: ACID, key: 'acid', name: 'Кислота', color: '#b9f263', description: 'Растворяет стену и расходуется в реакции.' },
  { id: POWDER, key: 'powder', name: 'Порох', color: '#cf91cd', description: 'Осыпается. При контакте с огнём взрывается.' },
  { id: WALL, key: 'wall', name: 'Стена', color: '#929ba8', description: 'Неподвижная преграда для частиц.' },
  { id: STEAM, key: 'steam', name: 'Пар', color: '#c2dce0', description: 'Поднимается и остывает обратно в воду.' },
  { id: EMPTY, key: 'eraser', name: 'Ластик', color: '#b4b4bc', description: 'Удаляет частицы и стены под кистью.' },
]

export const PRESETS: { id: Preset; name: string; tip: string }[] = [
  { id: 'hourglass', name: 'Песочные часы', tip: 'Песок проходит через горлышко и оседает в воде.' },
  { id: 'watergate', name: 'Водяной затвор', tip: 'Сотрите стенку в центре, чтобы открыть воду.' },
  { id: 'powderchain', name: 'Пороховая цепь', tip: 'Добавьте огонь к пороху, чтобы запустить цепную реакцию.' },
  { id: 'empty', name: 'Пустое поле', tip: 'Выберите материал и рисуйте на поле.' },
]

const RGB = [
  [12, 13, 16], [242, 201, 104], [65, 148, 247], [255, 112, 54],
  [173, 231, 83], [196, 132, 196], [119, 129, 143], [175, 205, 213],
]
const MATERIAL_TONES: number[][] = [
  [0, 0, 0], [20, 9, -13], [4, 9, 17], [14, -8, -19],
  [12, 18, -8], [16, 2, 18], [7, 9, 13], [4, 12, 12],
]
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number }

/** One byte per cell; visits prevent a moved particle being simulated twice per tick. */
export class SandWorld {
  readonly width: number
  readonly height: number
  readonly cells: Uint8Array
  readonly life: Uint16Array
  readonly tones: Uint8Array
  readonly visits: Uint32Array
  readonly counts = new Uint32Array(8)
  readonly sparks: Spark[] = []
  ticks = 0
  explosions = 0
  private seed: number
  private readonly blastQueue: Uint32Array
  private blastLength = 0

  constructor(width: number, height: number, seed = 8351927) {
    this.width = width
    this.height = height
    this.seed = seed
    this.cells = new Uint8Array(width * height)
    this.life = new Uint16Array(width * height)
    this.tones = new Uint8Array(width * height)
    this.visits = new Uint32Array(width * height)
    this.blastQueue = new Uint32Array(width * height)
  }

  random() {
    this.seed ^= this.seed << 13
    this.seed ^= this.seed >>> 17
    this.seed ^= this.seed << 5
    return (this.seed >>> 0) / 4294967296
  }

  get particles() {
    return this.counts[SAND] + this.counts[WATER] + this.counts[FIRE] + this.counts[ACID] + this.counts[POWDER] + this.counts[STEAM]
  }

  set(index: number, material: Material, lifetime?: number) {
    const old = this.cells[index]
    if (old) this.counts[old]--
    this.cells[index] = material
    if (material) this.counts[material]++
    this.life[index] = lifetime ?? (material === FIRE ? 25 + this.random() * 24 : material === STEAM ? 180 + this.random() * 180 : 0)
    this.tones[index] = this.random() * 22
    this.visits[index] = this.ticks
  }

  put(x: number, y: number, material: Material) {
    x = Math.round(x); y = Math.round(y)
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) this.set(y * this.width + x, material)
  }

  clear() {
    this.cells.fill(0); this.life.fill(0); this.visits.fill(0); this.counts.fill(0)
    this.sparks.length = 0; this.ticks = 0; this.explosions = 0; this.blastLength = 0
  }

  brush(x: number, y: number, radius: number, material: Material) {
    const r = Math.max(1, radius)
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue
        const px = Math.round(x + dx), py = Math.round(y + dy)
        if (px < 0 || px >= this.width || py < 0 || py >= this.height) continue
        const index = py * this.width + px
        if (material === EMPTY || this.cells[index] === EMPTY || this.cells[index] === STEAM || this.cells[index] === FIRE) this.set(index, material)
      }
    }
  }

  stroke(x0: number, y0: number, x1: number, y1: number, radius: number, material: Material) {
    const distance = Math.hypot(x1 - x0, y1 - y0)
    const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * .55)))
    for (let n = 0; n <= steps; n++) this.brush(x0 + (x1 - x0) * n / steps, y0 + (y1 - y0) * n / steps, radius, material)
  }

  private move(from: number, to: number) {
    const material = this.cells[to], life = this.life[to], tone = this.tones[to]
    this.cells[to] = this.cells[from]; this.life[to] = this.life[from]; this.tones[to] = this.tones[from]
    this.cells[from] = material; this.life[from] = life; this.tones[from] = tone
    this.visits[from] = this.ticks; this.visits[to] = this.ticks
  }

  private canFall(index: number, dense: boolean) {
    const target = this.cells[index]
    return target === EMPTY || target === FIRE || target === STEAM || (dense && (target === WATER || target === ACID))
  }

  private quench(index: number, x: number, y: number) {
    const w = this.width
    for (let dy = -1; dy <= 1; dy++) {
      if (y + dy < 0 || y + dy >= this.height) continue
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= w) continue
        const next = index + dy * w + dx
        if (this.cells[next] === FIRE) {
          this.set(next, EMPTY)
          this.set(index, STEAM)
          return true
        }
      }
    }
    return false
  }

  private explode(index: number) {
    this.blastLength = 1
    this.blastQueue[0] = index
    // Queue each powder cell at most once by removing it when enqueued.
    this.set(index, FIRE)
    let head = 0, bursts = 0
    while (head < this.blastLength) {
      const center = this.blastQueue[head++]
      const cx = center % this.width, cy = Math.floor(center / this.width)
      const radius = Math.max(5, Math.round(this.width * .035))
      bursts++
      for (let dy = -radius; dy <= radius; dy++) {
        const y = cy + dy
        if (y < 0 || y >= this.height) continue
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue
          const x = cx + dx
          if (x < 0 || x >= this.width) continue
          const next = y * this.width + x, material = this.cells[next]
          if (material === POWDER) {
            this.blastQueue[this.blastLength++] = next
            this.set(next, FIRE, 12 + this.random() * 18)
          } else if (material === WATER) this.set(next, STEAM)
          else if (material === WALL) {
            if (this.random() < .22) this.set(next, EMPTY)
          } else if (material !== FIRE && this.random() < .33) this.set(next, FIRE, 10 + this.random() * 18)
        }
      }
      // Fixed effect budget, independent of chain length.
      if (bursts <= 16) {
        for (let n = 0; n < 5 && this.sparks.length < 160; n++) {
          const angle = this.random() * Math.PI * 2, speed = 20 + this.random() * 55, life = .25 + this.random() * .4
          this.sparks.push({ x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, max: life })
        }
      }
    }
    this.explosions++
    this.blastLength = 0
  }

  step() {
    this.ticks++
    const w = this.width, h = this.height
    for (let y = h - 1; y >= 0; y--) {
      const direction = this.random() < .5 ? 1 : -1
      for (let k = 0; k < w; k++) {
        const x = direction === 1 ? k : w - 1 - k, index = y * w + x
        const material = this.cells[index]
        if (!material || material === WALL || this.visits[index] === this.ticks) continue
        this.visits[index] = this.ticks

        if (material === FIRE) {
          if (this.quenchFire(index, x, y)) continue
          if (this.life[index] <= 1) { this.set(index, EMPTY); continue }
          this.life[index]--
          let ignited = false
          for (let dy = -1; dy <= 1 && !ignited; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue
              const next = index + dy * w + dx
              if (this.cells[next] === POWDER) { this.explode(next); ignited = true; break }
            }
          }
          if (y > 0 && this.cells[index - w] === EMPTY && this.random() < .7) this.move(index, index - w)
          continue
        }

        if (material === STEAM) {
          if (this.life[index] <= 1) { this.set(index, WATER); continue }
          this.life[index]--
          if (y === 0) { this.set(index, EMPTY); continue }
          const drift = this.random() < .5 ? -1 : 1
          if (this.cells[index - w] === EMPTY) this.move(index, index - w)
          else if (x + drift >= 0 && x + drift < w && this.cells[index - w + drift] === EMPTY) this.move(index, index - w + drift)
          else if (x + drift >= 0 && x + drift < w && this.cells[index + drift] === EMPTY) this.move(index, index + drift)
          continue
        }

        if (material === WATER && this.quench(index, x, y)) continue
        if (material === ACID) {
          let consumed = false
          // Acid reacts before falling. One acid cell consumes one solid cell.
          const offset = this.random() < .5 ? -1 : 1
          for (let attempt = 0; attempt < 3; attempt++) {
            const next = attempt === 0 ? (y + 1 < h ? index + w : -1) : attempt === 1 ? (x + offset >= 0 && x + offset < w ? index + offset : -1) : (y > 0 ? index - w : -1)
            if (next >= 0 && (this.cells[next] === WALL || this.cells[next] === SAND || this.cells[next] === POWDER)) {
              this.set(next, EMPTY); this.set(index, EMPTY); consumed = true; break
            }
          }
          if (consumed) continue
        }

        const dense = material === SAND || material === POWDER
        if (y + 1 < h && this.canFall(index + w, dense)) { this.move(index, index + w); continue }
        const side = this.random() < .5 ? 1 : -1
        let moved = false
        for (let attempt = 0; attempt < 2; attempt++) {
          const dx = attempt ? -side : side
          if (x + dx >= 0 && x + dx < w && y + 1 < h && this.canFall(index + w + dx, dense)) {
            this.move(index, index + w + dx); moved = true; break
          }
        }
        if (moved || dense) continue
        // Liquids scan a few clear cells laterally, without crossing solid barriers.
        for (let attempt = 0; attempt < 2 && !moved; attempt++) {
          const dx = attempt ? -side : side
          let destination = index
          for (let distance = 1; distance <= 4; distance++) {
            if (x + distance * dx < 0 || x + distance * dx >= w) break
            const next = index + distance * dx
            if (this.cells[next] !== EMPTY && this.cells[next] !== STEAM && this.cells[next] !== FIRE) break
            destination = next
            if (y + 1 < h && this.cells[next + w] === EMPTY) break
          }
          if (destination !== index) { this.move(index, destination); moved = true }
        }
      }
    }
    this.updateSparks(1 / 60)
  }

  private quenchFire(index: number, x: number, y: number) {
    const w = this.width
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= this.height) continue
        const next = index + dy * w + dx
        if (this.cells[next] === WATER) { this.set(index, EMPTY); this.set(next, STEAM); return true }
      }
    }
    return false
  }

  private updateSparks(dt: number) {
    for (let n = this.sparks.length - 1; n >= 0; n--) {
      const spark = this.sparks[n]
      spark.life -= dt
      if (spark.life <= 0) { this.sparks.splice(n, 1); continue }
      spark.x += spark.vx * dt; spark.y += spark.vy * dt; spark.vy += 38 * dt
    }
  }

  render(context: CanvasRenderingContext2D, image: ImageData, cursor: { x: number; y: number; radius: number } | null, reducedMotion: boolean) {
    const data = image.data
    const w = this.width, h = this.height
    const midX = (w - 1) * .5, midY = (h - 1) * .5
    const radius = Math.max(1, Math.hypot(midX, midY))
    for (let index = 0; index < this.cells.length; index++) {
      const x = index % w, y = Math.floor(index / w), material = this.cells[index], p = index * 4
      if (!material) {
        const falloff = Math.max(0, 1 - Math.hypot((x - midX) * .82, (y - midY) * 1.08) / radius)
        const lift = Math.round(falloff * 5)
        data[p] = 9 + lift; data[p + 1] = 10 + lift; data[p + 2] = 14 + lift; data[p + 3] = 255
        continue
      }
      const rgb = RGB[material], tint = MATERIAL_TONES[material], grain = this.tones[index] - 11
      const above = y > 0 ? this.cells[index - w] : 0
      const below = y + 1 < h ? this.cells[index + w] : 0
      const left = x > 0 ? this.cells[index - 1] : 0
      const topLight = above !== material ? 9 : 0
      const underside = below !== material ? -7 : 0
      const sideLight = left !== material ? 3 : 0
      const rough = grain + topLight + underside + sideLight
      data[p] = rgb[0] + rough + tint[0]
      data[p + 1] = rgb[1] + rough + tint[1]
      data[p + 2] = rgb[2] + rough + tint[2]
      data[p + 3] = 255
      if (material === FIRE && this.life[index] < 12) { data[p] = 212; data[p + 1] = 65 + this.life[index] * 4; data[p + 2] = 35 }
    }
    context.putImageData(image, 0, 0)
    if (!reducedMotion) {
      for (const spark of this.sparks) {
        context.fillStyle = `rgba(255,209,118,${spark.life / spark.max})`
        context.fillRect(spark.x, spark.y, 1.5, 1.5)
      }
    }
    if (cursor) {
      context.strokeStyle = '#ffffffb8'; context.lineWidth = .7
      context.beginPath(); context.arc(cursor.x, cursor.y, cursor.radius + .5, 0, Math.PI * 2); context.stroke()
      context.fillStyle = '#fff'; context.fillRect(cursor.x - .5, cursor.y - .5, 1, 1)
    }
  }

  preset(preset: Preset) {
    this.clear()
    const w = this.width, h = this.height
    const line = (x0: number, y0: number, x1: number, y1: number, radius = 1) => this.stroke(x0 * w, y0 * h, x1 * w, y1 * h, radius, WALL)
    const fill = (x0: number, y0: number, x1: number, y1: number, material: Material) => {
      for (let y = Math.round(y0 * h); y < y1 * h; y++) for (let x = Math.round(x0 * w); x < x1 * w; x++) this.put(x, y, material)
    }
    if (preset === 'hourglass') {
      const span = Math.min(1, h / w * .9)
      const hourglassX = (x: number) => .5 + (x - .5) * span
      const edge = (x0: number, y0: number, x1: number, y1: number) => line(hourglassX(x0), y0, hourglassX(x1), y1)
      edge(.15, .12, .85, .12); edge(.15, .88, .85, .88)
      edge(.17, .13, .475, .49); edge(.83, .13, .525, .49)
      edge(.475, .51, .17, .87); edge(.525, .51, .83, .87)
      for (let y = Math.round(.15 * h); y < .47 * h; y++) {
        const left = .17 + (y / h - .13) / .36 * .305 + .018
        for (let x = Math.ceil(hourglassX(left) * w); x < hourglassX(1 - left) * w; x++) this.put(x, y, SAND)
      }
      for (let y = Math.round(.79 * h); y < .87 * h; y++) {
        const left = .475 - (y / h - .51) / .36 * .305 + .025
        for (let x = Math.ceil(hourglassX(left) * w); x < hourglassX(1 - left) * w; x++) this.put(x, y, WATER)
      }
      for (let y = .83 * h; y < .87 * h; y++) {
        const half = (y / h - .82) * 1.6
        for (let x = hourglassX(.5 - half) * w; x < hourglassX(.5 + half) * w; x++) this.put(x, y, SAND)
      }
    } else if (preset === 'watergate') {
      line(.07, .2, .07, .9); line(.07, .9, .93, .9); line(.93, .2, .93, .9)
      line(.48, .22, .48, .89, 2)
      fill(.09, .3, .46, .89, WATER)
      line(.58, .7, .86, .7); line(.58, .7, .58, .89)
      fill(.61, .82, .85, .89, SAND)
      line(.16, .15, .37, .15)
      fill(.18, .09, .35, .14, ACID)
    } else if (preset === 'powderchain') {
      line(.08, .9, .92, .9)
      // Supported fuses and filled vertical columns remain connected while waiting.
      for (let n = 0; n < 3; n++) {
        const y = .32 + n * .22
        line(.1, y + .012, .9, y + .012)
        fill(.13, y - .03, .87, y, POWDER)
        for (let bundle = 0; bundle < 4; bundle++) {
          const x = .19 + bundle * .17
          fill(x, y - .075, x + .07, y - .03, POWDER)
        }
      }
      fill(.84, .3, .87, .54, POWDER)
      fill(.13, .52, .16, .76, POWDER)
      line(.82, .3, .82, .55, 1); line(.89, .3, .89, .55, 1)
      line(.11, .52, .11, .77, 1); line(.18, .52, .18, .77, 1)
    }
  }

  /** Retain artwork when the layout changes; no React state per cell. */
  resized(width: number, height: number) {
    const next = new SandWorld(width, height, this.seed)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const source = Math.min(this.height - 1, Math.floor(y * this.height / height)) * this.width + Math.min(this.width - 1, Math.floor(x * this.width / width))
        const material = this.cells[source] as Material
        if (material) next.set(y * width + x, material, this.life[source])
      }
    }
    next.ticks = this.ticks; next.explosions = this.explosions
    return next
  }

  checksum() {
    let hash = 2166136261
    for (let n = 0; n < this.cells.length; n++) hash = Math.imul(hash ^ this.cells[n], 16777619)
    return hash >>> 0
  }
}
