import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const app = resolve(here, '..')
const root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('@playwright/test')
const ts = requireBase('typescript')
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const source = await readFile(resolve(app, 'simulation.ts'), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const { SandWorld, SAND, WATER, FIRE, ACID, POWDER, WALL, STEAM, EMPTY } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const proofs = []
const test = (name, run) => { run(); proofs.push({ name, pass: true }) }
test('sand falls', () => { const w = new SandWorld(16, 16); w.put(8, 2, SAND); w.step(); assert.equal(w.cells[3 * 16 + 8], SAND) })
test('sand settles and sinks through water', () => {
  const w = new SandWorld(16, 16)
  for (let y = 6; y < 16; y++) for (let x = 0; x < 16; x++) w.put(x, y, WATER)
  w.put(8, 5, SAND)
  for (let n = 0; n < 24; n++) w.step()
  assert.equal(w.counts[SAND], 1); assert.equal(w.counts[WATER], 160)
  assert.ok(w.cells.slice(15 * 16).includes(SAND))
})
test('water flows sideways on a floor', () => {
  const w = new SandWorld(16, 16)
  for (let x = 0; x < 16; x++) w.put(x, 15, WALL)
  w.put(8, 14, WATER); w.step()
  assert.equal(w.counts[WATER], 1); assert.notEqual(w.cells[14 * 16 + 8], WATER)
})
test('fire has a finite lifetime', () => { const w = new SandWorld(16, 16); w.set(8 * 16 + 8, FIRE, 1); w.step(); assert.equal(w.counts[FIRE], 0) })
test('water extinguishes fire and becomes steam', () => {
  const w = new SandWorld(16, 16); w.put(8, 7, FIRE); w.put(8, 8, WATER); w.step()
  assert.equal(w.counts[FIRE], 0); assert.equal(w.counts[STEAM], 1)
})
test('steam rises and condenses', () => {
  const w = new SandWorld(16, 16); w.set(10 * 16 + 8, STEAM, 2); w.step()
  assert.equal(w.cells[9 * 16 + 8], STEAM); w.step(); assert.equal(w.counts[STEAM], 0); assert.equal(w.counts[WATER], 1)
})
test('acid dissolves a wall and is consumed', () => {
  const w = new SandWorld(16, 16); w.put(8, 8, WALL); w.put(8, 7, ACID); w.step()
  assert.equal(w.counts[WALL], 0); assert.equal(w.counts[ACID], 0)
})
test('powder chain explodes and emits bounded particles', () => {
  const w = new SandWorld(32, 32); w.put(10, 20, FIRE)
  for (let x = 11; x <= 24; x++) w.put(x, 20, POWDER)
  w.step(); assert.ok(w.explosions > 0); assert.equal(w.counts[POWDER], 0); assert.ok(w.sparks.length > 0); assert.ok(w.sparks.length <= 160)
})
test('interpolated brush has no holes and erases', () => {
  const w = new SandWorld(64, 32); w.stroke(4, 12, 60, 12, 1, WALL)
  for (let x = 4; x <= 60; x++) assert.equal(w.cells[12 * 64 + x], WALL)
  w.stroke(4, 12, 60, 12, 2, EMPTY); assert.equal(w.counts[WALL], 0)
})
test('preset, resize and clear preserve accurate counts', () => {
  const w = new SandWorld(160, 200); w.preset('hourglass'); assert.ok(w.particles > 1500)
  const resized = w.resized(120, 150)
  const actual = new Uint32Array(8)
  for (const cell of resized.cells) if (cell) actual[cell]++
  assert.deepEqual(resized.counts, actual); resized.clear(); assert.equal(resized.particles, 0)
})
test('wide hourglass keeps an open neck and transfers sand to the lower chamber', () => {
  const w = new SandWorld(320, 165)
  w.preset('hourglass')
  const lowerSand = () => w.cells.slice(Math.ceil(w.height * .52) * w.width).filter(cell => cell === SAND).length
  const before = lowerSand(), total = w.counts[SAND]
  for (let n = 0; n < 240; n++) w.step()
  assert.ok(lowerSand() > before + 100)
  assert.equal(w.counts[SAND], total)
})
test('powder preset stays supported and its chain remains connected', () => {
  const w = new SandWorld(160, 200); w.preset('powderchain')
  for (let n = 0; n < 90; n++) w.step()
  const before = w.counts[POWDER]
  w.put(22, 60, FIRE)
  for (let n = 0; n < 30; n++) w.step()
  assert.ok(w.explosions > 0); assert.ok(w.counts[POWDER] < before * .05, `powder before=${before}; after=${w.counts[POWDER]}; rows=${Array.from({length: 10}, (_, band) => w.cells.slice(band * 20 * 160, (band + 1) * 20 * 160).filter(cell => cell === POWDER).length)}`)
})

await mkdir(here, { recursive: true })
const dependencyRoot = resolve(root, 'base/node_modules')
const config = {
  configFile: false, root: app, envFile: false, publicDir: false,
  plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(dependencyRoot, name).replaceAll('\\', '/') })), dedupe: ['react', 'react-dom'] },
  build: { outDir: resolve(here, 'dist'), emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 0, strictPort: false },
}
let server = null
let url
if (process.argv.includes('--isolated')) {
  await build(config)
  server = await preview(config)
  const address = server.httpServer.address()
  assert.ok(address && typeof address === 'object')
  url = `http://127.0.0.1:${address.port}/`
} else {
  const target = new URL(process.env.PORTFOLIO_TEST_URL ?? 'http://127.0.0.1:5180')
  if (target.pathname === '/') target.pathname = '/mini-apps/12-sand/'
  url = target.href
}
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' })
const errors = []
const shots = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  page.on('pageerror', error => errors.push(String(error)))
  await page.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(url)
  await page.locator('[data-testid="sand-canvas"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const canvas = page.locator('[data-testid="sand-canvas"]')
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.getAttribute('data-particles')) > 1000)
  await page.locator('[data-action="pause"]').click()
  assert.equal(await canvas.getAttribute('data-running'), 'false')
  const frozen = await canvas.getAttribute('data-hash')
  await page.waitForTimeout(180)
  assert.equal(await canvas.getAttribute('data-hash'), frozen)
  proofs.push({ name: 'pause freezes the real cell checksum', pass: true, checksum: frozen })
  const stepsBefore = Number(await canvas.getAttribute('data-steps'))
  await page.locator('[data-action="step"]').click()
  assert.equal(Number(await canvas.getAttribute('data-steps')), stepsBefore + 1)
  proofs.push({ name: 'single step advances exactly once', pass: true })
  await page.locator('[data-action="clear"]').click()
  assert.equal(await canvas.getAttribute('data-particles'), '0')
  let bounds = await canvas.boundingBox()
  assert.ok(bounds)
  for (const [key, id] of [['sand', SAND], ['water', WATER], ['fire', FIRE], ['acid', ACID], ['powder', POWDER], ['wall', WALL], ['steam', STEAM]]) {
    await page.locator('[data-action="clear"]').click()
    await page.locator(`[data-material="${key}"]`).click()
    assert.equal(await page.locator(`[data-material="${key}"]`).getAttribute('aria-pressed'), 'true')
    await canvas.scrollIntoViewIfNeeded(); bounds = await canvas.boundingBox(); assert.ok(bounds)
    await page.mouse.move(bounds.x + bounds.width * .2, bounds.y + bounds.height * .3)
    await page.mouse.down()
    await page.mouse.move(bounds.x + bounds.width * .8, bounds.y + bounds.height * .3, { steps: 4 })
    await page.mouse.up()
    const counts = JSON.parse(await canvas.getAttribute('data-counts'))
    assert.ok(counts[id] > 30, `${key} must paint real cells`)
    proofs.push({ name: `paint ${key}`, pass: true, count: counts[id] })
  }
  const beforeErase = Number(await canvas.getAttribute('data-particles'))
  await page.locator('[data-material="eraser"]').click()
  await canvas.focus(); await page.keyboard.press('Space')
  assert.ok(Number(await canvas.getAttribute('data-particles')) < beforeErase)
  proofs.push({ name: 'eraser removes painted cells', pass: true })
  await page.locator('[data-action="clear"]').click()
  await page.locator('[data-material="sand"]').click()
  await canvas.focus(); await page.keyboard.press('Space')
  assert.ok(Number(await canvas.getAttribute('data-particles')) > 0)
  proofs.push({ name: 'keyboard brush paints', pass: true })
  const smallBrushCount = Number(await canvas.getAttribute('data-particles'))
  await page.locator('[data-action="clear"]').click()
  await page.locator('#sand-brush-size').focus(); await page.keyboard.press('End')
  assert.equal(await page.locator('#sand-brush-size').inputValue(), '14')
  await canvas.focus(); await page.keyboard.press('Space')
  assert.ok(Number(await canvas.getAttribute('data-particles')) > smallBrushCount * 3)
  await page.locator('#sand-brush-size').focus(); await page.keyboard.press('Home')
  for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowRight')
  proofs.push({ name: 'brush size changes the actual painted area', pass: true })
  for (const preset of ['watergate', 'powderchain', 'empty', 'hourglass']) {
    await page.locator('#sand-preset').selectOption(preset)
    assert.equal(await page.locator('.sand-app').getAttribute('data-preset'), preset)
    const cells = Number(await canvas.getAttribute('data-particles'))
    assert.ok(preset === 'empty' ? cells === 0 : cells > 100)
    proofs.push({ name: `preset ${preset}`, pass: true, particles: cells })
  }
  await page.locator('[data-action="clear"]').click()
  await page.locator('[data-action="reset"]').click()
  assert.ok(Number(await canvas.getAttribute('data-particles')) > 1000)
  await page.locator('[data-action="pause"]').click()
  assert.equal(await canvas.getAttribute('data-running'), 'true')
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.getAttribute('data-steps')) > 0)
  await page.locator('[data-action="pause"]').click()
  proofs.push({ name: 'reset restores the selected scene and resume runs', pass: true })
  await page.locator('#sand-preset').selectOption('empty')
  await page.locator('[data-material="powder"]').click()
  await canvas.scrollIntoViewIfNeeded(); bounds = await canvas.boundingBox(); assert.ok(bounds)
  await canvas.click({ position: { x: bounds.width * .5, y: bounds.height * .5 } })
  await page.locator('[data-material="fire"]').click()
  await canvas.click({ position: { x: bounds.width * .5 + 10, y: bounds.height * .5 } })
  await page.locator('[data-action="step"]').click()
  assert.ok(Number(await canvas.getAttribute('data-explosions')) > 0)
  proofs.push({ name: 'painted powder and fire trigger an actual canvas explosion', pass: true })
  await page.locator('#sand-preset').selectOption('hourglass')
  await page.locator('[data-action="pause"]').click()
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.getAttribute('data-steps')) > 0)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')) })
  const hiddenSteps = await canvas.getAttribute('data-steps')
  await page.waitForTimeout(380)
  assert.equal(await canvas.getAttribute('data-steps'), hiddenSteps)
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForFunction(previous => Number(document.querySelector('canvas')?.getAttribute('data-steps')) > Number(previous), hiddenSteps)
  await page.locator('[data-action="pause"]').click()
  proofs.push({ name: 'visibility handler stops ticks and resumes without catch-up (synthetic visibility event)', pass: true })
  await page.locator('[data-material="sand"]').click()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 })
    await page.locator('#sand-preset').selectOption('hourglass')
    await page.locator('[data-action="reset"]').click()
    await page.locator('[data-action="pause"]').click()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(1800)
    await page.locator('[data-action="pause"]').click()
    await page.evaluate(() => window.scrollTo(0, 0))
    const geometry = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button, select, .lab-back, summary, input')]
      const bad = controls.flatMap(node => {
        const box = node.getBoundingClientRect()
        if (box.width === 0) return []
        return box.left < -.5 || box.right > innerWidth + .5 || box.height < 43.5 ? [{ label: node.getAttribute('aria-label') || node.textContent, x: box.x, right: box.right, height: box.height }] : []
      })
      const canvas = document.querySelector('canvas').getBoundingClientRect()
      const fontFamily = getComputedStyle(document.querySelector('.sand-app')).fontFamily
      return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, bad, canvas: { width: canvas.width, height: canvas.height }, fontFamily, fontLoaded: fontFamily.startsWith('"Segoe UI"') && document.fonts.check('14px "Segoe UI"') }
    })
    assert.ok(geometry.scrollWidth <= width, `overflow at ${width}`)
    assert.deepEqual(geometry.bad, [], `controls clipped or under 44px at ${width}`)
    assert.ok(geometry.canvas.height >= 310)
    assert.ok(geometry.fontLoaded)
    const path = resolve(here, `sand-${width}.png`)
    await page.screenshot({ path, fullPage: true }); shots.push(path)
    proofs.push({ name: `render ${width}`, pass: true, ...geometry })
  }
  await page.setViewportSize({ width: 1440, height: 1440 })
  const tallViewport = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect()
    const app = box('.sand-app'), stage = box('.sand-stage'), footer = box('.sand-footer')
    return { viewportHeight: innerHeight, appBottom: app.bottom, stageHeight: stage.height, footerBottom: footer.bottom, scrollHeight: document.documentElement.scrollHeight }
  })
  assert.ok(tallViewport.stageHeight > 660, `tall desktop field should grow beyond its old cap: ${tallViewport.stageHeight}`)
  assert.ok(Math.abs(tallViewport.footerBottom - tallViewport.viewportHeight) <= 1, `workbench should fill the tall viewport: ${JSON.stringify(tallViewport)}`)
  const tallPath = resolve(here, 'sand-tall-1440.png')
  await page.screenshot({ path: tallPath, fullPage: true }); shots.push(tallPath)
  proofs.push({ name: 'tall desktop viewport expands the field and reaches the bottom without a dead zone', pass: true, ...tallViewport })
  await page.locator('[data-material="sand"]').hover()
  const selectedHover = await page.locator('[data-material="sand"]').evaluate(node => ({ color: getComputedStyle(node).color, background: getComputedStyle(node).backgroundColor }))
  const contrast = ({ color, background }) => {
    const luminance = value => value.match(/\d+/g).slice(0, 3).map(Number).map(channel => { const n = channel / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4 }).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0)
    const a = luminance(color), b = luminance(background)
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
  }
  assert.ok(contrast(selectedHover) >= 4.5)
  await page.screenshot({ path: resolve(here, 'sand-selected-hover.png'), fullPage: true })
  await page.locator('[data-material="water"]').hover()
  const hover = await page.locator('[data-material="water"]').evaluate(node => ({ color: getComputedStyle(node).color, background: getComputedStyle(node).backgroundColor }))
  assert.ok(contrast(hover) >= 4.5)
  proofs.push({ name: 'hover and selected hover text contrast >= 4.5:1', pass: true, hover, selectedHover, hoverContrast: contrast(hover), selectedHoverContrast: contrast(selectedHover) })
  const touch = await browser.newContext({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' })
  const touchPage = await touch.newPage()
  await touchPage.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await touchPage.goto(url); await touchPage.locator('canvas').waitFor()
  await touchPage.locator('[data-action="pause"]').click()
  await touchPage.locator('[data-action="clear"]').click()
  await touchPage.locator('canvas').tap({ position: { x: 120, y: 80 } })
  assert.ok(Number(await touchPage.locator('canvas').getAttribute('data-particles')) > 0)
  assert.equal(await touchPage.locator('canvas').evaluate(node => getComputedStyle(node).touchAction), 'none')
  await touchPage.screenshot({ path: resolve(here, 'sand-touch-320.png'), fullPage: true })
  proofs.push({ name: '320px emulated touch paints; canvas owns touch gestures', pass: true })
  await touch.close()
  const reducedPage = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  await reducedPage.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await reducedPage.goto(url)
  assert.equal(await reducedPage.locator('canvas').getAttribute('data-running'), 'false')
  proofs.push({ name: 'reduced motion starts paused', pass: true })
  await reducedPage.close()
  assert.deepEqual(errors, [])
  if (process.argv.includes('--taste')) {
    const inspection = await promisify(execFile)(process.execPath, [resolve(process.env.USERPROFILE, '.agents/skills/design-taste-frontend/scripts/inspect.mjs'), url, '--app', '--out', resolve(here, 'taste')], { cwd: app, timeout: 110000 })
    console.log(inspection.stdout)
  }
  const report = { url, testedAt: new Date().toISOString(), productionBuild: Boolean(server) || new URL(url).port === '4180', proofs, shots, errors, physicalTelegram: false }
  await writeFile(resolve(here, 'results.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ pass: true, checks: proofs.length, screenshots: shots, errors }, null, 2))
} finally {
  await browser.close()
  if (server) await new Promise((done, reject) => server.httpServer.close(error => error ? reject(error) : done()))
}
