import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { cases as physicsCases } from './physics.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(resolve(here, '../../../base/package.json'))
const { chromium } = require('playwright')
const isolated = process.env.DRIVE_QA_ISOLATED === '1'
const { preview } = await import(pathToFileURL(require.resolve('vite')).href)
const server = isolated ? await preview({ configFile: false, root: resolve(here, '..'), publicDir: false, envFile: false, build: { outDir: resolve(here, 'dist') }, preview: { host: '127.0.0.1', port: 5187, strictPort: true } }) : null
const rawUrl = isolated ? 'http://127.0.0.1:5187/' : process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5180'
const target = new URL(rawUrl)
if (!isolated && target.pathname === '/') target.pathname = '/mini-apps/18-drive/'
const url = target.href, screenshots = resolve(here, 'screenshots')
mkdirSync(screenshots, { recursive: true })
const report = { url, physics: physicsCases.length, checks: [], screenshots: [], errors: [], limitations: ['Chromium browser emulation, not a physical Telegram WebView.', 'Visibility and pointer cancellation are also exercised with synthetic browser events.', 'Exact parking geometry and drift finish/score gates are tested through the real pure engine exports; there is no runtime debug/cheat bridge.'] }
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || 'chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 })
await context.addInitScript(() => { localStorage.setItem('portfolio:appearance', 'dark'); localStorage.setItem('portfolio:locale', 'ru') })
const page = await context.newPage()
page.on('pageerror', error => report.errors.push(error.message))
const app = page.locator('.night-drive')
const number = async name => Number(await app.getAttribute(`data-${name}`))
const wait = async fn => page.waitForFunction(fn, undefined, { timeout: 8000 })
const restart = async () => { await page.locator('[data-action="restart"]').click(); await page.locator('canvas').focus(); await page.waitForTimeout(120) }
const check = name => { report.checks.push(name); console.log(`PASS ${name}`) }

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await app.waitFor(); await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.title(), 'Ночное вождение')
  assert.equal(await app.getAttribute('data-state'), 'ready')
  assert.equal(await page.locator('#level-select option').count(), 3)
  check('Title, own app identity, three parking levels and initial ready state')

  await page.locator('canvas').focus()
  await page.keyboard.down('w')
  await wait(() => Number(document.querySelector('.night-drive')?.getAttribute('data-speed')) > 4)
  await page.keyboard.down('d'); await page.waitForTimeout(500)
  await page.keyboard.up('d'); await page.keyboard.up('w')
  assert.ok((await number('angle')) > .08 && (await number('x')) > 20.52)
  await page.keyboard.down('s'); await wait(() => Number(document.querySelector('.night-drive')?.getAttribute('data-speed')) < .2); await page.keyboard.up('s')
  check('Document WASD accelerates, steering changes heading/position, brake stops')

  await restart(); await page.keyboard.down('ArrowUp')
  await wait(() => Number(document.querySelector('.night-drive')?.getAttribute('data-speed')) > 5)
  await page.locator('[data-action="gear"]').click()
  assert.equal(await app.getAttribute('data-gear'), 'D')
  assert.match(await page.locator('.track-status').innerText(), /Сначала остановитесь/)
  await page.keyboard.up('ArrowUp')
  await page.locator('[data-action="pause"]').click()
  assert.equal(await app.getAttribute('data-state'), 'paused')
  const pausedY = await number('y'), pausedTime = await number('elapsed')
  await page.waitForTimeout(350)
  assert.equal(await number('y'), pausedY); assert.equal(await number('elapsed'), pausedTime)
  await page.locator('[data-action="resume"]').click()
  const resumedSpeed = await number('speed'); await page.waitForTimeout(450)
  assert.ok((await number('speed')) <= resumedSpeed + .2)
  check('Moving D/R is rejected; pause freezes position/time and clears held gas')

  await restart(); await page.keyboard.down('w'); await page.waitForTimeout(250)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await app.getAttribute('data-state'), 'paused')
  const hiddenTime = await number('elapsed'); await page.waitForTimeout(250); assert.equal(await number('elapsed'), hiddenTime)
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
  await page.keyboard.up('w'); await page.locator('[data-action="resume"]').click()
  check('Hidden-document event explicitly pauses and requires resume')

  await page.locator('#level-select').selectOption('reverse')
  await page.locator('[data-action="gear"]').click()
  assert.equal(await app.getAttribute('data-gear'), 'R')
  await page.locator('canvas').focus(); await page.keyboard.down('w'); await page.waitForTimeout(650); await page.keyboard.up('w')
  assert.ok((await number('forward-speed')) < -.5 && (await number('y')) < 24.8)
  await restart(); assert.equal(await app.getAttribute('data-gear'), 'D'); assert.equal(await number('collisions'), 0); assert.equal(await number('elapsed'), 0); assert.equal(await number('y'), 25)
  await page.locator('#level-select').selectOption('pocket')
  assert.equal(await app.getAttribute('data-level'), 'pocket'); assert.equal(await number('speed'), 0)
  check('Reverse moves backwards; reset clears gear/time/collisions; tight pocket selectable')

  // Real Chromium touch dispatch: two independent fingers hold the gas and drag the wheel.
  await page.locator('#level-select').selectOption('quay')
  const wheel = await page.locator('[data-control="steering"]').boundingBox()
  const gas = await page.locator('[data-control="throttle"]').boundingBox()
  const cdp = await context.newCDPSession(page)
  const gasTouch = { x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 }
  const wheelTouch = { x: wheel.x + wheel.width / 2, y: wheel.y + 10, id: 2 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gasTouch, wheelTouch] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [gasTouch, { x: wheel.x + wheel.width - 8, y: wheel.y + wheel.height / 2, id: 2 }] })
  await page.waitForTimeout(700)
  assert.ok((await number('speed')) > 3 && (await number('steering')) > .1)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(900)
  assert.ok(Math.abs(await number('steering')) < .04)
  assert.equal(await page.locator('[data-control="throttle"]').getAttribute('data-held'), 'false')
  check('Two-finger gas + wheel works simultaneously; released wheel springs to centre')

  await restart()
  const gasBox = await page.locator('[data-control="throttle"]').boundingBox()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gasBox.x + gasBox.width / 2, y: gasBox.y + 30, id: 1 }] })
  await page.waitForTimeout(300)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  assert.equal(await page.locator('[data-control="throttle"]').getAttribute('data-held'), 'false')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal(await app.getAttribute('data-state'), 'paused')
  await restart(); await page.waitForTimeout(300); assert.equal(await number('speed'), 0)
  check('Pointer cancellation/blur clear inputs; restart always works from pause')

  // Complete the easy bay through public keyboard controls and visible position/speed instruments.
  let pressedGas = false, pressedBrake = false
  await page.locator('canvas').focus()
  const deadline = Date.now() + 25000
  while (Date.now() < deadline && await app.getAttribute('data-state') !== 'complete') {
    const remaining = (await number('y')) - 8
    const speed = (await number('forward-speed'))
    const desired = Math.min(4, Math.sqrt(Math.max(0, remaining - .08) * 6))
    const throttle = speed < desired - .15 && remaining > .12
    const brake = speed > desired + .03 || remaining <= .12
    if (throttle !== pressedGas) { await page.keyboard[throttle ? 'down' : 'up']('w'); pressedGas = throttle }
    if (brake !== pressedBrake) { await page.keyboard[brake ? 'down' : 'up']('s'); pressedBrake = brake }
    await page.waitForTimeout(75)
  }
  await page.keyboard.up('w'); await page.keyboard.up('s')
  assert.equal(await app.getAttribute('data-state'), 'complete')
  assert.match(await page.locator('.result-message').innerText(), /Припарковано/)
  assert.equal(await number('collisions'), 0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('portfolio:night-drive:v1')))
  assert.ok(saved.levels.quay.accuracy > 80 && saved.levels.quay.collisions === 0)
  await page.screenshot({ path: resolve(screenshots, 'parking-win-390.png'), fullPage: true })
  report.screenshots.push('parking-win-390.png')
  await page.locator('[data-action="next-level"]').click()
  assert.equal(await app.getAttribute('data-level'), 'reverse')
  assert.equal(await app.getAttribute('data-state'), 'ready')
  await page.reload({ waitUntil: 'domcontentloaded' }); await app.waitFor()
  assert.doesNotMatch(await page.locator('.best-result').innerText(), /Пока нет/)
  check('Real keyboard drive parks, saves validated record, Next loads reverse and best restores on reload')

  await page.locator('[data-mode-button="drift"]').click()
  assert.equal(await app.getAttribute('data-mode'), 'drift')
  assert.equal(await page.locator('#level-select option').count(), 2)
  assert.equal(await page.locator('[data-control="handbrake"]').count(), 1)
  await page.locator('canvas').focus(); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.down('a'); await page.waitForTimeout(800)
  await page.keyboard.down('Space'); await page.waitForTimeout(400); await page.keyboard.up('Space'); await page.waitForTimeout(700)
  await page.keyboard.up('a'); await page.keyboard.up('w')
  assert.ok((await number('speed')) > 4 && Math.abs((await number('angle')) - Math.PI / 2) > .1)
  assert.ok((await number('score')) > 0, 'Actual controlled keyboard drift earns points')
  await page.screenshot({ path: resolve(screenshots, 'drift-active-390.png'), fullPage: true }); report.screenshots.push('drift-active-390.png')
  await page.locator('#level-select').selectOption('dock')
  assert.equal(await app.getAttribute('data-level'), 'dock'); assert.equal(await number('score'), 0); assert.equal(await number('collisions'), 0)
  await page.locator('[data-action="pause"]').click(); await restart(); assert.equal(await app.getAttribute('data-state'), 'ready')
  check('Real keyboard/handbrake drift earns points; both courses and attempt reset work')

  const widths = [320, 390, 768, 1440]
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : width === 768 ? 1024 : 844 })
    await page.locator('[data-mode-button="parking"]').click()
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(130)
    const measure = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button, select, summary, .lab-back')].filter(element => element.getClientRects().length)
      return { overflow: document.documentElement.scrollWidth > innerWidth, font: document.fonts.check('14px "Manrope Variable"'), controls: controls.map(element => { const r = element.getBoundingClientRect(); return { name: element.getAttribute('aria-label') || element.textContent.trim(), x: r.x, right: r.right, width: r.width, height: r.height } }), arena: document.querySelector('.arena').getBoundingClientRect().toJSON() }
    })
    assert.equal(measure.overflow, false, `${width} overflow`); assert.equal(measure.font, true)
    for (const control of measure.controls) {
      assert.ok(control.x >= -.1 && control.right <= width + .1, `${width} clipped control ${control.name}`)
      assert.ok(control.height >= 43.9 && control.width >= 43.9, `${width} small target ${control.name}: ${control.width}x${control.height}`)
    }
    assert.ok(measure.arena.height > 350)
    for (const currentMode of ['parking', 'drift']) {
      await page.locator(`[data-mode-button="${currentMode}"]`).click(); await page.waitForTimeout(100)
      const file = `${currentMode}-${width}.png`
      await page.screenshot({ path: resolve(screenshots, file), fullPage: true }); report.screenshots.push(file)
    }
    check(`${width}px: no clipping/overflow, real font, all controls >=44px, parking/drift PNGs`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-mode-button="parking"]').click()
  for (const id of ['reverse', 'pocket']) {
    await page.locator('#level-select').selectOption(id); await page.waitForTimeout(100)
    const file = `${id}-390.png`; await page.screenshot({ path: resolve(screenshots, file), fullPage: true }); report.screenshots.push(file)
  }
  await page.locator('[data-mode-button="drift"]').click(); await page.locator('#level-select').selectOption('dock'); await page.waitForTimeout(100)
  await page.screenshot({ path: resolve(screenshots, 'dock-390.png'), fullPage: true }); report.screenshots.push('dock-390.png')

  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload({ waitUntil: 'domcontentloaded' }); await app.waitFor()
  await page.locator('canvas').focus(); await page.keyboard.press('p'); assert.equal(await app.getAttribute('data-state'), 'paused'); await page.keyboard.press('p'); assert.equal(await app.getAttribute('data-state'), 'ready')
  check('Reduced-motion render and P keyboard pause/resume')
  const fineContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await fineContext.addInitScript(() => { localStorage.setItem('portfolio:appearance', 'dark'); localStorage.setItem('portfolio:locale', 'ru') })
  const fine = await fineContext.newPage()
  await fine.goto(url, { waitUntil: 'domcontentloaded' }); await fine.locator('.night-drive').waitFor()
  for (const width of widths) {
    await fine.setViewportSize({ width, height: 1000 })
    for (const selector of ['[data-mode-button="parking"]', '[data-mode-button="drift"]', '[data-control="throttle"]', '[data-control="brake"]']) {
      await fine.locator(selector).hover()
      const ratio = await fine.locator(selector).evaluate(element => {
        const rgb = color => color.match(/[\d.]+/g).map(Number)
        const foreground = rgb(getComputedStyle(element).color)
        let parent = element, background
        while (parent) {
          const candidate = rgb(getComputedStyle(parent).backgroundColor)
          if (candidate.length < 4 || candidate[3] > .99) { background = candidate; break }
          parent = parent.parentElement
        }
        const luminance = values => values.slice(0, 3).map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0)
        const a = luminance(foreground), b = luminance(background || [16, 17, 18])
        return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
      })
      assert.ok(ratio >= 4.5, `${width}px ${selector} hover contrast ${ratio}`)
    }
  }
  await fineContext.close()
  check('Precise-pointer hover and selected hover preserve >=4.5:1 text contrast at all four widths')
  // Browser's virtual clock accelerates the actual RAF/physics loop, not game state.
  const timed = await context.newPage()
  await timed.clock.install()
  await timed.goto(url, { waitUntil: 'domcontentloaded' }); await timed.locator('.night-drive').waitFor()
  await timed.locator('[data-mode-button="drift"]').click(); await timed.locator('canvas').focus(); await timed.keyboard.down('w')
  await timed.clock.runFor(46000); await timed.keyboard.up('w')
  assert.equal(await timed.locator('.night-drive').getAttribute('data-state'), 'complete')
  assert.equal(Number(await timed.locator('.night-drive').getAttribute('data-elapsed')), 45)
  await timed.locator('[data-action="retry"]').click()
  assert.equal(await timed.locator('.night-drive').getAttribute('data-state'), 'ready')
  await timed.close()
  check('Actual browser RAF attempt finishes at 45 seconds and result Retry restarts (Playwright virtual clock)')
  assert.deepEqual(report.errors, [])
  report.passed = true
} catch (error) {
  report.passed = false; report.failure = error.stack || String(error)
  await page.screenshot({ path: resolve(screenshots, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  writeFileSync(resolve(here, 'results.json'), JSON.stringify(report, null, 2))
  await browser.close()
  if (server) await new Promise(done => server.httpServer.close(done))
}
console.log(`Night Drive browser: ${report.checks.length} checks passed at ${url}`)
