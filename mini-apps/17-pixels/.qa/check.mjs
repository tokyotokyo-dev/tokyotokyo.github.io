import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('playwright')
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const artifacts = resolve(app, '.qa/artifacts')
await mkdir(artifacts, { recursive: true })
const typed = spawnSync(process.execPath, [requireBase.resolve('typescript/bin/tsc'), '-p', resolve(app, 'tsconfig.json')], { cwd: app, encoding: 'utf8' })
assert.equal(typed.status, 0, typed.stdout + typed.stderr)
const config = {
  configFile: false, envFile: false, root: app, publicDir: false,
  cacheDir: resolve(app, '.qa/vite-cache'), plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') })) },
  build: { outDir: resolve(app, '.qa/dist'), emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 0, strictPort: true },
}
const isolated = process.argv.includes('--isolated')
let server
let origin
if (isolated) {
  await build(config)
  server = await preview(config)
  origin = `http://127.0.0.1:${server.httpServer.address().port}`
} else {
  const target = new URL(process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5180')
  if (target.pathname === '/') target.pathname = '/mini-apps/17-pixels/'
  origin = target.href
}
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || [chromium.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Users/quququw/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'].find(existsSync)
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
const errors = []
const results = []
const storageKey = 'portfolio:pixels:v1'
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true })
  await context.route('https://telegram.org/**', route => route.abort())
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin)
  await page.evaluate(() => document.fonts.ready)
  await page.locator('[data-pixel-canvas]').waitFor()
  const snapshot = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey)
  const filled = d => d.layers.flatMap(l => l.pixels).filter(Boolean).length
  const top = d => d.layers.find(l => l.id === d.activeId)
  const at = (d, x, y) => top(d).pixels[y * 32 + x]
  const tool = id => page.locator(`button[data-tool="${id}"]`).click()
  const openPanel = async name => {
    const button = page.locator(`.dock-tabs [data-panel="${name}"]`)
    if (await button.isVisible()) await button.click()
  }
  const openFile = async (target = page) => {
    if (!await target.locator('.file-menu').getAttribute('open').then(value => value !== null)) await target.locator('.file-menu > summary').click()
  }
  const action = async name => {
    if (['add-layer', 'layer-up', 'layer-down', 'merge-layer', 'delete-layer'].includes(name)) await openPanel('layers')
    if (name === 'export') await openFile()
    await page.locator(`[data-action="${name}"]`).click()
  }
  const chooseColor = async color => { await openPanel('palette'); await page.locator(`[data-color="${color}"]`).click() }
  async function empty() {
    await action('templates'); await page.locator('[data-template="empty"]').click()
    await openPanel('palette')
    for (const axis of ['horizontal', 'vertical']) {
      const button = page.locator(`[data-symmetry="${axis}"]`)
      if (await button.getAttribute('aria-pressed') === 'true') await button.click()
    }
    await tool('pencil'); await chooseColor('#2867db')
  }
  async function point(x, y) {
    await page.locator('[data-canvas-stage]').scrollIntoViewIfNeeded()
    const b = await page.locator('[data-artboard]').boundingBox()
    return { x: b.x + (x + .5) / 32 * b.width, y: b.y + (y + .5) / 32 * b.height }
  }
  async function pixel(x, y) { const p = await point(x, y); await page.mouse.click(p.x, p.y) }
  async function draw(points) {
    const first = await point(...points[0]); await page.mouse.move(first.x, first.y); await page.mouse.down()
    for (const p of points.slice(1)) { const c = await point(...p); await page.mouse.move(c.x, c.y, { steps: 8 }) }
    await page.mouse.up()
  }
  async function canvasPixel(x, y) {
    return page.locator('[data-pixel-canvas]').evaluate((c, p) => [...c.getContext('2d').getImageData(p.x, p.y, 1, 1).data], { x, y })
  }

  await empty(); await draw([[2, 3], [7, 3]])
  assert.equal(filled(await snapshot()), 6)
  await action('undo'); assert.equal(filled(await snapshot()), 0)
  await action('redo'); assert.equal(filled(await snapshot()), 6)
  results.push('Pencil interpolation; one undo/redo for a complete six-pixel stroke')

  await empty(); await chooseColor('#26313d')
  await draw([[4, 4], [12, 4], [12, 12], [4, 12], [4, 4]])
  const outline = await snapshot(); assert.equal(filled(outline), 32)
  await tool('fill'); await chooseColor('#2867db'); await pixel(7, 7)
  const bucket = await snapshot()
  assert.equal(filled(bucket), 81); assert.equal(at(bucket, 7, 7), '#2867db'); assert.equal(at(bucket, 3, 7), null)
  await action('undo'); assert.equal(filled(await snapshot()), 32)
  await action('redo'); assert.equal(filled(await snapshot()), 81)
  await tool('eyedropper'); await pixel(4, 4)
  assert.equal(await page.locator('[data-app]').getAttribute('data-tool'), 'pencil')
  assert.equal(await page.locator('[data-color="#26313d"]').getAttribute('aria-pressed'), 'true')
  await tool('eraser'); await pixel(4, 4); assert.equal(at(await snapshot(), 4, 4), null)
  await action('undo'); assert.equal(at(await snapshot(), 4, 4), '#26313d')
  results.push('Bounded flood fill; fill undo/redo; composite eyedropper; transparent eraser')

  await empty()
  await page.locator('[data-symmetry="horizontal"]').click(); await page.locator('[data-symmetry="vertical"]').click()
  await pixel(3, 5)
  const symmetric = await snapshot(); assert.equal(filled(symmetric), 4)
  for (const [x, y] of [[3, 5], [28, 5], [3, 26], [28, 26]]) assert.equal(at(symmetric, x, y), '#2867db')
  await action('undo'); assert.equal(filled(await snapshot()), 0)
  await action('redo'); assert.equal(filled(await snapshot()), 4)
  results.push('Combined horizontal and vertical symmetry is one history action')

  await empty(); await pixel(5, 5); await action('add-layer')
  assert.equal((await snapshot()).layers.length, 4)
  await chooseColor('#df718b'); await pixel(5, 5)
  assert.deepEqual(await canvasPixel(5, 5), [223, 113, 139, 255])
  await openPanel('layers')
  await page.locator('[data-selected="true"] [data-action="toggle-layer"]').click()
  assert.deepEqual(await canvasPixel(5, 5), [40, 103, 219, 255])
  await action('undo'); assert.deepEqual(await canvasPixel(5, 5), [223, 113, 139, 255])
  await action('layer-down'); assert.deepEqual(await canvasPixel(5, 5), [40, 103, 219, 255])
  await action('undo'); await action('merge-layer')
  assert.equal((await snapshot()).layers.length, 3); assert.deepEqual(await canvasPixel(5, 5), [223, 113, 139, 255])
  await action('undo'); assert.equal((await snapshot()).layers.length, 4)
  await action('redo'); assert.equal((await snapshot()).layers.length, 3)
  await action('delete-layer'); assert.equal((await snapshot()).layers.length, 2)
  await action('undo'); assert.equal((await snapshot()).layers.length, 3)
  results.push('Add, hide, reorder, merge, delete layers; compositing and operation-level undo/redo')

  await empty()
  const cdp = await context.newCDPSession(page)
  await page.locator('[data-canvas-stage]').scrollIntoViewIfNeeded()
  const stage = await page.locator('[data-canvas-stage]').boundingBox()
  const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
  const touch = async (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id, radiusX: 3, radiusY: 3, force: 1 })) })
  await touch('touchStart', [{ x: center.x - 24, y: center.y }])
  await touch('touchStart', [{ x: center.x - 24, y: center.y }, { x: center.x + 24, y: center.y }])
  await touch('touchMove', [{ x: center.x - 60, y: center.y }, { x: center.x + 60, y: center.y }])
  await page.waitForFunction(() => Number(document.querySelector('[data-canvas-stage]').dataset.zoom) > 1.8)
  await touch('touchMove', [{ x: center.x - 30, y: center.y + 10 }, { x: center.x + 90, y: center.y + 10 }])
  await touch('touchEnd', [])
  assert.equal(filled(await snapshot()), 0, 'A second finger must cancel the provisional pencil stroke')
  assert.deepEqual(await canvasPixel(13, 16), [0, 0, 0, 0])
  assert.ok(Math.abs(Number(await page.locator('[data-canvas-stage]').getAttribute('data-pan-x'))) > 5)
  await touch('touchStart', [{ x: center.x, y: center.y }])
  assert.equal(await page.locator('[data-magnifier]').count(), 1)
  await touch('touchEnd', [])
  assert.equal(filled(await snapshot()), 1)
  results.push('Real browser touch events: pinch, two-finger pan, stroke cancellation, magnifier, post-gesture drawing')

  await empty()
  await page.locator('[data-pixel-canvas]').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space')
  assert.equal(filled(await snapshot()), 1)
  await page.keyboard.press('Control+z'); assert.equal(filled(await snapshot()), 0)
  await page.keyboard.press('Control+Shift+z'); assert.equal(filled(await snapshot()), 1)
  results.push('Keyboard cursor, drawing, undo and redo')

  await empty(); await pixel(7, 8)
  for (const format of ['png', 'webp']) {
    await openFile()
    await page.locator(`[data-format="${format}"]`).click()
    const [download] = await Promise.all([page.waitForEvent('download'), action('export')])
    const file = resolve(artifacts, `alpha-test.${format}`); await download.saveAs(file)
    const bytes = [...await readFile(file)]
    const decoded = await page.evaluate(async ({ bytes, format }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: `image/${format}` }))
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height
      const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0)
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let transparent = 0, solid = 0, partial = 0, wrongPosition = 0
      for (let i = 0; i < rgba.length; i += 4) {
        const x = i / 4 % 512, y = Math.floor(i / 4 / 512)
        if (rgba[i + 3] === 0) transparent++
        else if (rgba[i + 3] === 255) solid++
        else partial++
        if ((x >= 112 && x < 128 && y >= 128 && y < 144) !== (rgba[i + 3] === 255)) wrongPosition++
      }
      return { width: bitmap.width, height: bitmap.height, transparent, solid, partial, wrongPosition }
    }, { bytes, format })
    assert.deepEqual(decoded, { width: 512, height: 512, transparent: 512 * 512 - 256, solid: 256, partial: 0, wrongPosition: 0 })
    assert.equal(download.suggestedFilename(), `pixel-stickers.${format}`)
  }
  results.push('Downloaded PNG and WebP decoded: 512×512, 261888 transparent pixels, exact 16×16 solid block, no antialiasing or checkerboard')

  const saved = await snapshot(); await page.reload(); assert.deepEqual(await snapshot(), saved)
  assert.equal(await page.locator('[data-app]').getAttribute('data-layer-count'), '3')
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, layers: [{ pixels: ['invalid'] }] })), storageKey)
  await page.reload(); assert.equal((await snapshot()).layers.length, 3); assert.ok(filled(await snapshot()) > 100)
  results.push('Local layer restoration; malformed persisted data rejected and replaced by a valid template')

  const customNames = await snapshot()
  customNames.name = 'Открыть Кот'; customNames.nameIsAutomatic = false
  customNames.layers.find(l => l.id === customNames.activeId).name = 'Детали'
  customNames.layers.find(l => l.id === customNames.activeId).nameIsAutomatic = false
  await page.evaluate(({ key, drawing }) => localStorage.setItem(key, JSON.stringify(drawing)), { key: storageKey, drawing: customNames })
  await page.reload()
  await openPanel('layers')
  await page.locator('.locale-toggle').click()
  assert.equal(await page.locator('.template-trigger span').innerText(), 'Открыть Кот')
  assert.equal(await page.locator('[data-selected="true"] .layer-select span').innerText(), 'Детали')
  assert.equal(await page.locator('[data-selected="true"] .layer-select').getAttribute('aria-label'), 'Select layer Детали')
  assert.deepEqual(await snapshot(), customNames)
  await page.locator('.locale-toggle').click()
  await page.locator('.appearance-toggle').click()
  assert.deepEqual(await snapshot(), customNames)
  await page.locator('.appearance-toggle').click()
  results.push('Custom document/layer names remain verbatim in English, including names that match dictionary entries; language toggle retains the drawing')

  for (const kind of ['ghost', 'ship', 'cat']) {
    await action('templates'); await page.locator(`[data-template="${kind}"]`).click()
    assert.ok(filled(await snapshot()) > 100); assert.equal((await snapshot()).layers.length, 3)
  }
  for (let i = 0; i < 5; i++) await action('add-layer')
  assert.equal((await snapshot()).layers.length, 8); assert.equal(await page.locator('[data-action="add-layer"]').isDisabled(), true)
  for (let i = 0; i < 5; i++) await action('undo')
  results.push('Cat, ghost, ship and empty templates; enforced eight-layer limit')

  const recovery = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true })
  await recovery.route('https://telegram.org/**', route => route.abort())
  await recovery.addInitScript(key => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError'); return setItem.call(this, name, value) }
  }, storageKey)
  const recoveryPage = await recovery.newPage()
  recoveryPage.on('pageerror', error => errors.push(error.message))
  await recoveryPage.goto(origin)
  assert.match(await recoveryPage.locator('.working-status.save-error').innerText(), /Память недоступна/)
  await recoveryPage.evaluate(() => { HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null) } })
  await openFile(recoveryPage)
  await recoveryPage.locator('[data-action="export"]').click()
  assert.match(await recoveryPage.locator('.notice').innerText(), /Попробуйте PNG/)
  assert.match(await recoveryPage.locator('.file-panel .export-feedback').innerText(), /Попробуйте PNG/)
  assert.equal(await recoveryPage.locator('[data-action="export"]').isEnabled(), true)
  await recoveryPage.reload()
  await openFile(recoveryPage)
  const recoveredDownload = recoveryPage.waitForEvent('download')
  await recoveryPage.locator('[data-action="export"]').click()
  await recoveredDownload
  await recovery.close()
  results.push('Unavailable local storage keeps a usable editor; failed export restores the download control; PNG download works after restoring the browser encoder')

  await empty(); await pixel(4, 5)
  const beforePreferences = await snapshot()
  await action('zoom-in')
  const zoomBeforePreferences = await page.locator('[data-canvas-stage]').getAttribute('data-zoom')
  await page.locator('.appearance-toggle').click(); await page.locator('.locale-toggle').click()
  assert.deepEqual(await snapshot(), beforePreferences)
  assert.equal(await page.locator('[data-canvas-stage]').getAttribute('data-zoom'), zoomBeforePreferences)
  await page.locator('.appearance-toggle').click(); await page.locator('.locale-toggle').click()
  await action('zoom-out'); assert.equal(await page.locator('[data-canvas-stage]').getAttribute('data-zoom'), '1.000')
  await action('zoom-in'); await page.locator('.zoom-fit').click()
  assert.equal(await page.locator('[data-canvas-stage]').getAttribute('data-zoom'), '1.000')
  await page.locator('.grid-button').click(); assert.equal(await page.locator('.pixel-grid').count(), 1)
  await page.locator('.grid-button').click(); assert.equal(await page.locator('.pixel-grid').count(), 0)
  await openPanel('palette')
  await page.locator('.hex-input').fill('#123456'); await page.locator('.hex-input').blur()
  await pixel(5, 5); assert.equal(at(await snapshot(), 5, 5), '#123456')
  await page.locator('[data-custom-color]').fill('#654321'); await pixel(6, 5)
  assert.equal(at(await snapshot(), 6, 5), '#654321')
  await page.locator('.hex-input').fill('#oops'); await page.locator('.hex-input').blur()
  assert.equal(await page.locator('.hex-input').inputValue(), '#654321')
  await openPanel('layers'); await openPanel('preview')
  assert.equal(await page.locator('.preview-grid').isVisible(), true)
  await openPanel('palette')
  await openFile(); await page.keyboard.press('Escape')
  assert.equal(await page.locator('.file-menu').getAttribute('open'), null)
  await openFile(); await page.locator('.document-bar .dimensions').click()
  assert.equal(await page.locator('.file-menu').getAttribute('open'), null)
  await page.locator('.file-menu > summary').focus(); await page.keyboard.press('Enter')
  assert.notEqual(await page.locator('.file-menu').getAttribute('open'), null)
  await page.keyboard.press('Escape')
  results.push('Mobile palette/layers/preview panels; File opens and closes with Escape/outside click; custom color and invalid HEX recovery; grid and zoom; locale/theme retain pixels and zoom')

  await action('templates'); await page.locator('[data-template="cat"]').click()
  await openPanel('palette')
  await page.reload()
  await page.mouse.move(0, 0)
  const measurements = []
  for (const appearance of ['light', 'dark']) for (const locale of ['ru', 'en']) for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 900 })
    if (await page.locator('html').getAttribute('data-appearance') !== appearance) await page.locator('.appearance-toggle').click()
    if (await page.locator('html').getAttribute('lang') !== locale) await page.locator('.locale-toggle').click()
    await openPanel('palette')
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.fonts.ready)
    await page.locator('[data-app]').scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: resolve(artifacts, `pixels-${appearance}-${locale}-${width}.png`), fullPage: true })
    const measure = await page.evaluate(() => {
      const targets = [...document.querySelectorAll('button, input, a[href], summary')].filter(e => e.getBoundingClientRect().width && !e.closest('dialog'))
      const clipped = targets.filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 }).map(e => e.getAttribute('aria-label') || e.textContent)
      const stage = document.querySelector('[data-canvas-stage]').getBoundingClientRect()
      const artboard = document.querySelector('[data-artboard]').getBoundingClientRect()
      const colors = document.querySelector('.palette').getBoundingClientRect()
      return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, clipped, stageWidth: stage.width, stageTop: stage.top, artboardWidth: artboard.width, paletteTop: colors.top, smallTouch: targets.filter(e => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44).map(e => e.getAttribute('aria-label') || e.textContent) }
    })
    assert.ok(measure.scrollWidth <= width); assert.deepEqual(measure.clipped, []); assert.deepEqual(measure.smallTouch, [])
    assert.ok(measure.stageTop < 150); assert.ok(measure.stageWidth >= 290)
    assert.ok(measure.artboardWidth <= 512, 'Desktop artboard must stay at the reference 512px or smaller')
    if (width === 1440) assert.equal(measure.artboardWidth, 512, 'Desktop 100% artboard matches the reference scale')
    if (width === 320) assert.equal(measure.artboardWidth, 256, '320px phone keeps the existing fitted board size')
    if (width === 390) assert.equal(measure.artboardWidth, 320, '390px phone keeps the existing fitted board size')
    if (width < 768) assert.ok(measure.paletteTop < 720, 'Palette must follow quick tools in the first phone screen')
    const contrast = await page.evaluate(() => {
      const rgba = value => (value.match(/[\d.]+/g) || []).map(Number)
      const blend = (front, back) => front.slice(0, 3).map((n, i) => n * (front[3] ?? 1) + back[i] * (1 - (front[3] ?? 1)))
      const background = element => {
        const value = rgba(getComputedStyle(element).backgroundColor)
        return value[3] === 0 ? element.parentElement ? background(element.parentElement) : [255, 255, 255] : value[3] === undefined || value[3] === 1 ? value : blend(value, element.parentElement ? background(element.parentElement) : [255, 255, 255])
      }
      const luminance = color => color.slice(0, 3).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0)
      const targets = [...document.querySelectorAll('button, input, summary, h1, h2, p, label, figcaption, .dimensions, .coordinate, .hex-control > span')].filter(e => e.getBoundingClientRect().width && !e.closest(':disabled') && (e.tagName === 'INPUT' || e.textContent.trim()))
      const ratios = targets.map(element => {
        const a = luminance(rgba(getComputedStyle(element).color)), b = luminance(background(element))
        return { label: element.getAttribute('aria-label') || element.textContent.trim(), ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }
      })
      return { minimum: Math.min(...ratios.map(r => r.ratio)), violations: ratios.filter(r => r.ratio < 4.5) }
    })
    assert.deepEqual(contrast.violations, [])
    measurements.push({ appearance, locale, ...measure, contrast })
  }
  // Use a separate fine-pointer context: a touch context intentionally suppresses hover styles.
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await desktop.route('https://telegram.org/**', route => route.abort())
  const hoverPage = await desktop.newPage()
  await hoverPage.goto(origin); await hoverPage.evaluate(() => document.fonts.ready)
  const hover = []
  for (const appearance of ['light', 'dark']) {
    if (await hoverPage.locator('html').getAttribute('data-appearance') !== appearance) await hoverPage.locator('.appearance-toggle').click()
    await hoverPage.locator('button[data-tool="pencil"]').hover()
    const colors = await hoverPage.locator('button[data-tool="pencil"]').evaluate(e => ({ ink: getComputedStyle(e).color, background: getComputedStyle(e).backgroundColor }))
    assert.equal(colors.ink, appearance === 'light' ? 'rgb(255, 255, 255)' : 'rgb(32, 32, 32)')
    assert.equal(colors.background, appearance === 'light' ? 'rgb(52, 52, 52)' : 'rgb(225, 225, 225)')
    await hoverPage.screenshot({ path: resolve(artifacts, `pixels-${appearance}-selected-hover.png`), fullPage: true })
    await hoverPage.keyboard.press('Tab')
    await hoverPage.locator('button[data-tool="pencil"]').focus()
    const focus = await hoverPage.locator('button[data-tool="pencil"]').evaluate(e => ({ visible: e.matches(':focus-visible'), outline: getComputedStyle(e).outlineStyle, width: getComputedStyle(e).outlineWidth }))
    assert.deepEqual(focus, { visible: true, outline: 'solid', width: '2px' })
    await hoverPage.screenshot({ path: resolve(artifacts, `pixels-${appearance}-focus.png`), fullPage: true })
    hover.push({ appearance, ...colors, focus })
  }
  await hoverPage.emulateMedia({ reducedMotion: 'reduce' })
  const reducedMotion = await hoverPage.locator('button[data-tool="pencil"]').evaluate(e => ({ transitionDuration: getComputedStyle(e).transitionDuration, animationName: getComputedStyle(e).animationName }))
  assert.deepEqual(reducedMotion, { transitionDuration: '0s', animationName: 'none' })
  results.push('Reduced-motion preference disables transitions and animations')
  const mobile = await browser.newContext({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  await mobile.route('https://telegram.org/**', route => route.abort())
  const touchPage = await mobile.newPage()
  await touchPage.goto(origin); await touchPage.evaluate(() => document.fonts.ready)
  const touchLayout = await touchPage.evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches, hover: matchMedia('(hover: hover)').matches, hexFont: getComputedStyle(document.querySelector('.hex-input')).fontSize, width: document.documentElement.scrollWidth }))
  assert.equal(touchLayout.coarse, true); assert.equal(touchLayout.hover, false); assert.equal(touchLayout.hexFont, '16px'); assert.equal(touchLayout.width, 320)
  for (const appearance of ['light', 'dark']) {
    if (await touchPage.locator('html').getAttribute('data-appearance') !== appearance) await touchPage.locator('.appearance-toggle').click()
    for (const panel of ['palette', 'layers', 'preview']) {
      await touchPage.locator(`.dock-tabs [data-panel="${panel}"]`).click()
      await touchPage.evaluate(() => new Promise(requestAnimationFrame))
      const clipped = await touchPage.evaluate(() => [...document.querySelectorAll('button, input, summary')].filter(e => {
        const r = e.getBoundingClientRect()
        return r.width && !e.closest('dialog') && (r.left < 0 || r.right > innerWidth || r.width < 44 || r.height < 44)
      }).map(e => e.getAttribute('aria-label') || e.textContent))
      assert.deepEqual(clipped, [])
      await touchPage.screenshot({ path: resolve(artifacts, `pixels-touch-${appearance}-${panel}-320.png`), fullPage: true })
    }
    await openFile(touchPage)
    await touchPage.evaluate(() => new Promise(requestAnimationFrame))
    await touchPage.screenshot({ path: resolve(artifacts, `pixels-touch-${appearance}-file-320.png`), fullPage: true })
    await touchPage.keyboard.press('Escape')
    await touchPage.locator('[data-action="templates"]').click()
    await touchPage.screenshot({ path: resolve(artifacts, `pixels-touch-${appearance}-templates-320.png`), fullPage: true })
    await touchPage.keyboard.press('Escape')
  }
  assert.deepEqual(errors, [])
  results.push('Final renders at 320/390/768/1440; no horizontally clipped controls; 44px minimum target height; selected hover; coarse-touch 320px layout with 16px input')
  await writeFile(resolve(artifacts, 'report.json'), JSON.stringify({ status: 'pass', url: origin, production: isolated || !origin.includes(':5180'), results, measurements, hover, reducedMotion, touchLayout, errors, limitations: ['Chromium emulation; physical Telegram WebView, iOS native color picker and download destination require device testing.'] }, null, 2))
  console.log(JSON.stringify({ status: 'pass', results, measurements, hover, reducedMotion, touchLayout, errors, artifacts }, null, 2))
} finally {
  await browser.close()
  if (server) await new Promise(resolveClose => server.httpServer.close(resolveClose))
}
