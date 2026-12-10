import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('playwright')
const sharp = requireBase('sharp')
const artifactDir = resolve(app, '.qa/artifacts')
await mkdir(artifactDir, { recursive: true })
const typed = spawnSync(process.execPath, [resolve(root, 'base/node_modules/typescript/bin/tsc'), '-p', resolve(app, '.qa/tsconfig.json')], { cwd: root, stdio: 'inherit' })
assert.equal(typed.status, 0, 'Glitch strict TypeScript check')
const built = spawnSync(process.execPath, [resolve(app, '.qa/serve.mjs'), 'build'], { cwd: root, stdio: 'inherit' })
assert.equal(built.status, 0, 'Glitch-only production build')

const port = Number(process.env.GLITCH_QA_PORT ?? 5194)
const isolated = process.env.GLITCH_QA_ISOLATED === '1'
const configuredURL = process.env.PORTFOLIO_TEST_URL ?? process.env.GLITCH_QA_URL ?? 'http://127.0.0.1:5180'
const url = isolated ? `http://127.0.0.1:${port}/mini-apps/14-glitch/` : new URL('/mini-apps/14-glitch/', configuredURL).href
let server
if (isolated) {
  server = spawn(process.execPath, [resolve(app, '.qa/serve.mjs')], { cwd: root, env: { ...process.env, GLITCH_QA_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise((resolveReady, reject) => {
    let output = ''
    const timer = setTimeout(() => { server.kill(); reject(new Error(`Glitch preview server did not start: ${output}`)) }, 15000)
    server.stdout.on('data', chunk => { output += chunk.toString().replace(/\x1b\[[0-9;]*m/g, ''); if (output.includes(`:${port}`)) { clearTimeout(timer); resolveReady() } })
    server.stderr.on('data', chunk => { output += chunk })
    server.once('exit', code => { clearTimeout(timer); reject(new Error(`Preview exited ${code}: ${output}`)) })
  })
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
const results = { url, checks: [], layouts: [], physicalTelegram: false, errors }
const record = name => { results.checks.push(name); console.log(`PASS ${name}`) }

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  page.on('pageerror', error => errors.push(error.message))
  const requests = []
  page.on('request', request => requests.push({ method: request.method(), url: request.url() }))
  // The optional host SDK is external; editing and exporting must work without it.
  await page.route('https://telegram.org/**', route => route.abort())
  await page.goto(url)
  await page.locator('#download-photo').waitFor({ state: 'visible' })
  const idle = () => page.waitForFunction(() => document.querySelector('.preview-stage')?.getAttribute('aria-busy') === 'false', undefined, { timeout: 15000 })
  await idle()
  assert.equal(await page.title(), 'Глитч-студия')
  const hash = (target = page) => target.locator('#photo-preview').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    let hash = 2166136261
    for (const byte of data) hash = Math.imul(hash ^ byte, 16777619)
    return `${canvas.width}x${canvas.height}:${hash >>> 0}`
  })
  const setSlider = async (name, value) => {
    await page.locator('#inspector-effects').click()
    const group = { rgb: 'rgb', direction: 'rgb', grain: 'vhs', scanlines: 'vhs', warp: 'vhs', pixel: 'pixel', matrix: 'matrix', opacity: 'matrix' }[name]
    if (await page.locator(`#group-${group}`).getAttribute('aria-expanded') !== 'true') await page.locator(`#group-${group}`).click()
    await page.locator(`#effect-${name}`).fill(String(value))
    await idle()
  }
  const selectPreset = async id => {
    await page.locator('#inspector-presets').click()
    await page.locator(`#preset-${id}`).click()
    await idle()
  }
  const initial = await hash()
  await page.locator('#reset-effects').click(); await idle()
  const demoClean = await hash()
  assert.notEqual(initial, demoClean)
  record('Bundled photo opens offline from image services; initial RGB alters real pixels')

  for (const [name, value] of [['rgb', 24], ['grain', 70], ['scanlines', 70], ['warp', 65], ['pixel', 24], ['matrix', 60]]) {
    await page.locator('#reset-effects').click(); await idle()
    await setSlider(name, value)
    assert.notEqual(await hash(), demoClean, `${name} must alter pixels`)
  }
  await setSlider('opacity', 90)
  const opaqueMatrix = await hash()
  await setSlider('opacity', 0)
  assert.equal(await hash(), demoClean)
  assert.notEqual(opaqueMatrix, demoClean)
  await page.locator('#reset-effects').click(); await idle()
  await setSlider('rgb', 24)
  const horizontal = await hash()
  await setSlider('direction', 90)
  assert.notEqual(await hash(), horizontal)
  record('RGB strength/direction, grain, scanlines, warping, pixel size, code density/opacity change output pixels')

  await page.locator('#reset-effects').click(); await idle()
  await page.locator('#group-vhs').click()
  await page.locator('#effect-date').check(); await idle()
  const dateOne = await hash()
  assert.notEqual(dateOne, demoClean)
  await page.locator('#effect-dateValue').fill('2001-01-01'); await idle()
  assert.notEqual(await hash(), dateOne)
  await selectPreset('mix')
  const mixed = await hash()
  assert.notEqual(mixed, demoClean)
  assert.notEqual(mixed, horizontal)
  record('Date overlay and combined preset render into pixels')

  const compare = page.locator('#compare-before')
  await compare.focus()
  await page.keyboard.down('Space')
  assert.equal(await hash(), demoClean)
  assert.equal(await compare.getAttribute('aria-pressed'), 'true')
  await page.keyboard.up('Space')
  assert.equal(await hash(), mixed)
  await page.keyboard.down('Enter'); assert.equal(await hash(), demoClean)
  await page.keyboard.up('Enter'); assert.equal(await hash(), mixed)
  const bounds = await compare.boundingBox()
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await page.mouse.down(); assert.equal(await hash(), demoClean)
  await page.mouse.move(10, 10); await page.mouse.up(); assert.equal(await hash(), mixed)
  await compare.focus(); await page.keyboard.down('Space'); await compare.blur(); await page.keyboard.up('Space')
  assert.equal(await hash(), mixed)
  record('Before hold works with Space, Enter and pointer capture; blur/release restore processed image')

  const fixtureSVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="a"><stop stop-color="#1b72cf"/><stop offset="1" stop-color="#ef6176"/></linearGradient></defs><path fill="url(#a)" d="M0 0h800v600H0z"/><circle cx="260" cy="230" r="120" fill="#f0df62"/><path d="M0 450L800 90M0 550L800 190" stroke="#203e2e" stroke-width="30"/></svg>')
  const fixture = await sharp(fixtureSVG).png().toBuffer()
  await page.locator('#photo-upload').setInputFiles({ name: 'local-test.png', mimeType: 'image/png', buffer: fixture }); await idle()
  assert.equal(await page.locator('.photo-name').innerText(), 'local-test.png')
  assert.equal(await page.locator('#photo-preview').getAttribute('width'), '800')
  const uploadedClean = await hash()
  assert.notEqual(uploadedClean, demoClean)
  await selectPreset('mix')
  const uploadedMixed = await hash()
  assert.notEqual(uploadedMixed, uploadedClean)
  await page.locator('#reset-effects').click(); await idle()
  assert.equal(await hash(), uploadedClean)
  record('Local file upload uses real image dimensions; reset restores exact original RGBA pixels')

  await selectPreset('mix')
  for (const format of ['png', 'jpeg']) {
    await page.locator(`#format-${format}`).click()
    const pending = page.waitForEvent('download')
    await page.locator('#download-photo').click()
    const download = await pending
    const file = resolve(artifactDir, `export.${format === 'jpeg' ? 'jpg' : 'png'}`)
    await download.saveAs(file)
    const bytes = await readFile(file)
    const metadata = await sharp(bytes).metadata()
    assert.equal(metadata.format, format)
    assert.equal(metadata.width, 800); assert.equal(metadata.height, 600)
    assert.match(download.suggestedFilename(), /local-test-glitch\.(png|jpg)$/)
    if (format === 'png') {
      const raw = await sharp(bytes).ensureAlpha().raw().toBuffer()
      const canvasPixels = await page.locator('#photo-preview').evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data))
      assert.equal(Buffer.compare(raw, Buffer.from(canvasPixels)), 0, 'PNG contains exact processed preview pixels')
    }
  }
  record('PNG/JPEG downloads are valid 800×600 files; PNG is pixel-identical to processed preview')

  const beforeInvalid = await hash()
  await page.locator('#photo-upload').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') })
  await page.getByRole('alert').waitFor()
  assert.equal(await hash(), beforeInvalid)
  await page.locator('#photo-upload').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') })
  await page.getByRole('alert').filter({ hasText: 'формат' }).waitFor()
  record('Corrupt and unsupported files show useful errors without losing the current edit')

  const oriented = await sharp(fixture).resize(400, 240).jpeg().withMetadata({ orientation: 6 }).toBuffer()
  await page.locator('#photo-upload').setInputFiles({ name: 'orientation-6.jpg', mimeType: 'image/jpeg', buffer: oriented }); await idle()
  const dimensions = await page.locator('#photo-preview').evaluate(canvas => [canvas.width, canvas.height])
  assert.deepEqual(dimensions, [240, 400])
  record('JPEG EXIF orientation 6 decodes upright at 240×400')

  const big = await sharp(fixture).resize(3200, 2200).jpeg().toBuffer()
  await page.locator('#photo-upload').setInputFiles({ name: 'large.jpg', mimeType: 'image/jpeg', buffer: big }); await idle()
  const bigSize = await page.locator('#photo-preview').evaluate(canvas => [canvas.width, canvas.height])
  assert.deepEqual(bigSize, [2048, 1408])
  assert.match(await page.locator('.size-notice').innerText(), /3200 × 2200.*2048 × 1408/)
  const oversized = Buffer.alloc(40); oversized.writeUInt32BE(0x89504e47, 0); oversized.writeUInt32BE(0x0d0a1a0a, 4); oversized.writeUInt32BE(100000, 16); oversized.writeUInt32BE(100000, 20)
  await page.locator('#photo-upload').setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: oversized })
  await page.getByRole('alert').filter({ hasText: '80 мегапикселей' }).waitFor()
  record('Large photos reduce with an explicit size notice; oversized headers reject before decoding')

  await page.locator('.preview-stage').evaluate(async (stage, bytes) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png' }))
    stage.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
  }, Array.from(fixture))
  await idle()
  assert.equal(await page.locator('.photo-name').innerText(), 'dropped.png')
  record('Desktop drop loads a local image')

  await page.locator('#photo-upload').setInputFiles({ name: 'Фото', mimeType: 'image/png', buffer: fixture }); await idle()
  const namedPhoto = await hash()
  await page.locator('.locale-toggle').click()
  assert.equal(await page.locator('.photo-name').innerText(), 'Фото')
  assert.equal(await page.locator('.photo-name').getAttribute('title'), 'Фото')
  assert.equal(await hash(), namedPhoto)
  await page.locator('.locale-toggle').click()
  record('A user filename matching a dictionary entry remains verbatim when switching to English; image pixels are retained')

  await page.goto(url); await idle()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => document.fonts.ready)
    const layout = await page.evaluate(() => {
      const preview = document.querySelector('#photo-preview').getBoundingClientRect()
      const clipped = [...document.querySelectorAll('button, input[type="range"], input[type="date"], canvas, fieldset, .presets')].flatMap(element => {
        const r = element.getBoundingClientRect()
        return r.width && (r.left < -0.5 || r.right > innerWidth + 0.5) ? [{ selector: element.id || element.className || element.tagName, left: r.left, right: r.right }] : []
      })
      return { width: innerWidth, scroll: document.documentElement.scrollWidth, preview: { width: preview.width, height: preview.height }, clipped }
    })
    assert.equal(layout.scroll, width)
    assert.deepEqual(layout.clipped, [])
    assert.ok(layout.preview.width >= (width < 760 ? width - 34 : 300))
    await page.screenshot({ path: resolve(artifactDir, `desktop-${width}.png`), fullPage: true })
    results.layouts.push(layout)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await selectPreset('rgb')
  await page.locator('#preset-rgb').hover()
  await page.screenshot({ path: resolve(artifactDir, 'selected-hover-390.png'), fullPage: true })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.locator('#inspector-effects').click()
  await page.locator('#group-vhs').click()
  await page.locator('#effect-date').check(); await idle()
  await page.screenshot({ path: resolve(artifactDir, 'vhs-date-320.png'), fullPage: true })
  await page.locator('#group-matrix').click()
  await setSlider('matrix', 45)
  await page.locator('#format-jpeg').click()
  await page.screenshot({ path: resolve(artifactDir, 'matrix-jpeg-320.png'), fullPage: true })
  record('320/390/768/1440 layouts: preview and every preset/slider edge remain in viewport')

  const touch = await browser.newContext({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const touchPage = await touch.newPage()
  await touchPage.route('https://telegram.org/**', route => route.abort())
  await touchPage.goto(url)
  await touchPage.waitForFunction(() => document.querySelector('.preview-stage')?.getAttribute('aria-busy') === 'false')
  await touchPage.screenshot({ path: resolve(artifactDir, 'touch-320.png'), fullPage: true })
  const touchMetrics = await touchPage.locator('#effect-rgb').boundingBox()
  assert.ok(touchMetrics.height >= 44)
  await touch.close()
  record('320 px touch emulation: 44 px slider targets; screenshot saved')
  const fallbackPage = await browser.newPage()
  await fallbackPage.route('https://telegram.org/**', route => route.abort())
  await fallbackPage.addInitScript(() => { window.Worker = undefined })
  await fallbackPage.goto(url)
  await fallbackPage.waitForFunction(() => document.querySelector('.preview-stage')?.getAttribute('aria-busy') === 'false')
  assert.equal(await hash(fallbackPage), initial)
  await fallbackPage.locator('#inspector-presets').click()
  await fallbackPage.locator('#preset-mix').click()
  await fallbackPage.waitForFunction(() => document.querySelector('.preview-stage')?.getAttribute('aria-busy') === 'false')
  assert.equal(await hash(fallbackPage), mixed)
  await fallbackPage.close()
  record('Worker-unavailable Canvas fallback produces the same RGB and mixed-effect pixels')
  assert.equal(requests.filter(request => request.method !== 'GET' || /\/api\//.test(request.url)).length, 0)
  assert.equal(requests.filter(request => !request.url.startsWith(new URL(url).origin) && !request.url.startsWith('https://telegram.org/')).length, 0)
  assert.deepEqual(errors, [])
  record('No photo upload/network API requests, no external image runtime requests, no page errors')
  await writeFile(resolve(artifactDir, 'results.json'), JSON.stringify(results, null, 2))
  console.log(`Glitch Studio: ${results.checks.length} checks passed. Artifacts: ${artifactDir}`)
} finally {
  await browser.close()
  server?.kill()
}
