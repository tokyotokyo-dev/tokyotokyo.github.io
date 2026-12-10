import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(app, '../..')
const output = resolve(app, '.qa/screenshots')
await mkdir(output, { recursive: true })
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('@playwright/test')
const { preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const isolated = process.env.LOCK_QA_ISOLATED === '1'
const server = isolated ? await preview({ configFile: false, root: app, publicDir: false, build: { outDir: resolve(app, '.qa/dist') }, preview: { host: '127.0.0.1', port: 4299, strictPort: true } }) : null
const browser = await chromium.launch({ headless: true, channel: process.env.LOCK_BROWSER_CHANNEL || 'chrome' })
const failures = []
const results = { source: isolated ? 'isolated production build' : 'portfolio server', widths: [], checks: [], physicalTelegram: false, errors: [] }
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
await context.route('https://telegram.org/**', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
await context.addInitScript(() => {
  localStorage.setItem('portfolio:appearance', 'dark')
  localStorage.setItem('portfolio:locale', 'ru')
  window.__haptics = []
  window.Telegram = { WebApp: { HapticFeedback: { impactOccurred: style => window.__haptics.push({ style, at: performance.now() }) } } }
})
const page = await context.newPage()
page.on('pageerror', error => failures.push(String(error)))
const base = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5180/'
const url = isolated ? 'http://127.0.0.1:4299/' : base.includes('/mini-apps/') ? base : new URL('mini-apps/19-lock/', base.endsWith('/') ? base : `${base}/`).href
const state = () => page.locator('[data-app="lock"]').evaluate(element => ({
  angle: Number(element.dataset.angle), turn: Number(element.dataset.turn), strain: Number(element.dataset.strain),
  lock: Number(element.dataset.lock), broken: Number(element.dataset.broken), stage: element.dataset.stage, held: element.dataset.held === 'true',
}))
const wait = (predicate, timeout = 3000) => page.waitForFunction(predicate, undefined, { timeout })
async function setAngle(angle) {
  const input = page.locator('[data-angle-input]')
  await input.focus()
  const before = (await state()).angle
  const count = Math.round(Math.abs(angle - before) * 2)
  const key = angle >= before ? 'ArrowRight' : 'ArrowLeft'
  for (let i = 0; i < count; i++) await input.press(key)
  assert.ok(Math.abs((await state()).angle - angle) < .01, 'native angle slider sets angle')
}
async function settle() {
  await page.keyboard.up('Space')
  await wait(() => Number(document.querySelector('[data-app="lock"]').dataset.turn) < .002 && Number(document.querySelector('[data-app="lock"]').dataset.strain) < .002)
}
async function probe(angle) {
  await settle()
  await setAngle(angle)
  await page.keyboard.down('Space')
  let previous = -1, stable = 0, observed = 0
  const deadline = Date.now() + 2800
  while (Date.now() < deadline) {
    await page.waitForTimeout(65)
    const current = await state()
    observed = Math.max(observed, current.turn)
    if (current.stage === 'opened' || current.stage === 'finished') { await page.keyboard.up('Space'); return { opened: true, turn: 1 } }
    assert.equal(current.broken, 1, 'search releases at a stall instead of breaking picks')
    if (current.turn - previous < .003) stable++; else stable = 0
    if (stable >= 2 && current.turn > .03) break
    previous = current.turn
  }
  await page.keyboard.up('Space')
  return { opened: false, turn: observed }
}

try {
  await page.goto(url)
  await page.locator('.mechanism').waitFor()
  assert.equal(await page.title(), 'Отмычка')
  assert.equal(await page.locator('h1').innerText(), 'Отмычка')
  assert.equal(await page.locator('[data-preview-name]').count(), 0)
  await page.waitForTimeout(250)
  assert.equal((await state()).turn, 0)
  assert.equal((await state()).strain, 0)
  assert.equal(await page.evaluate(() => window.__haptics.length), 0, 'no haptics without torque')
  results.checks.push('Own title; untouched mechanism and silent haptics before input')

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 920 })
    await page.screenshot({ path: resolve(output, `lock-${width}.png`), fullPage: true })
    const geometry = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button, .back-button, input, summary')].filter(element => !element.disabled).map(element => {
        const box = element.getBoundingClientRect()
        return { name: element.getAttribute('aria-label') || element.textContent, x: box.x, right: box.right, width: box.width, height: box.height }
      })
      const mechanism = document.querySelector('.mechanism').getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth > innerWidth, controls, mechanism: { left: mechanism.left, right: mechanism.right } }
    })
    assert.equal(geometry.overflow, false, `no horizontal overflow ${width}`)
    for (const control of geometry.controls) { assert.ok(control.x >= 0 && control.right <= width + 1, `control visible ${control.name} at ${width}`); assert.ok(control.width >= 43.5 && control.height >= 43.5, `44 px control ${control.name}`) }
    assert.ok(geometry.mechanism.left >= -1 && geometry.mechanism.right <= width + 1, `whole mechanism visible ${width}`)
    results.widths.push({ width, ...geometry })
  }
  results.checks.push('320/390/768/1440: mechanism and controls in bounds, minimum 44 px targets')
  await page.setViewportSize({ width: 390, height: 844 })

  // Native slider keyboard adjustment, then a deliberate wrong-angle break.
  await setAngle(75)
  await page.keyboard.down('Space')
  await wait(() => Number(document.querySelector('[data-app="lock"]').dataset.strain) > .3)
  const heldState = await state()
  assert.ok(heldState.turn > 0 && heldState.turn < .3)
  await page.screenshot({ path: resolve(output, 'wrong-angle-strain.png'), fullPage: true })
  await wait(() => document.querySelector('[data-app="lock"]').dataset.stage === 'replacing', 6000)
  assert.equal((await state()).broken, 1)
  await page.keyboard.up('Space')
  await wait(() => document.querySelector('[data-app="lock"]').dataset.stage === 'playing')
  assert.equal((await state()).strain, 0)
  assert.equal((await state()).turn, 0)
  const pulses = await page.evaluate(() => window.__haptics)
  assert.ok(pulses.some(pulse => pulse.style === 'heavy'), 'jam/break haptics triggered')
  results.checks.push('Wrong angle stalls; sustained torque bends/breaks; new pick resets strain and turn; heavy haptic sequence')

   // Two separate pointer IDs. Only actual input events manipulate game state.
   await setAngle(0)
   const pad = page.locator('[data-angle-pad]')
  const padBox = await pad.boundingBox()
  const torque = page.locator('[data-torque]')
  const torqueBox = await torque.boundingBox()
  await page.mouse.click(padBox.x + padBox.width * .2, padBox.y + padBox.height * .2)
  assert.equal((await state()).angle, 0, 'the plate background does not start a pick drag')
  const cdp = await context.newCDPSession(page)
   const pickPoint = { x: padBox.x + padBox.width * .5, y: padBox.y + padBox.height * .78, id: 11 }
  const torquePoint = { x: torqueBox.x + 30, y: torqueBox.y + 30, id: 22 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pickPoint] })
  const chosen = (await state()).angle
   assert.ok(Math.abs(chosen) < 5, 'touching the actual pick grip sets its angle around the cylinder pivot')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pickPoint, torquePoint] })
  await page.waitForTimeout(180)
  assert.equal((await state()).held, true)
   await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...pickPoint, x: padBox.x + padBox.width * .8, y: padBox.y + 10 }, torquePoint] })
  assert.ok(Math.abs((await state()).angle - chosen) < .1, 'pick locks while torque is held')
   await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
   assert.equal((await state()).held, false)
   await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pickPoint] })
   await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...pickPoint, x: padBox.x + padBox.width * .8 }] })
   await wait(() => Number(document.querySelector('[data-app="lock"]').dataset.angle) > 20)
   await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
   results.checks.push('Pick grip drag follows the pivot; plate clicks do not move angle; separate angle/torque pointers; angle locks under torque; pointercancel releases')
  await settle()

  // Find each hidden angle from observable cylinder travel; never read source targets or inject game state.
  for (let lock = 1; lock <= 4; lock++) {
    assert.equal((await state()).lock, lock)
    assert.equal(await page.locator('.pin-stack').count(), lock + 4, `lock ${lock} displays its specified pin count`)
    let opened = false, strongest = { angle: 0, turn: -1 }
    const tested = []
    for (const angle of [-70, -50, -30, -10, 10, 30, 50, 70]) {
      const result = await probe(angle)
      tested.push({ angle, ...result })
      if (result.opened) { opened = true; break }
      if (result.turn > strongest.turn) strongest = { angle, turn: result.turn }
    }
    if (!opened) {
      for (let angle = strongest.angle - 10; angle <= strongest.angle + 10; angle += 2) {
        const result = await probe(angle)
        tested.push({ angle, ...result })
        if (result.opened) { opened = true; break }
      }
    }
    assert.equal(opened, true, `lock ${lock} solved from observable travel`)
    assert.equal((await state()).strain, 0)
    assert.equal((await state()).turn, 1)
    await page.screenshot({ path: resolve(output, `opened-${lock}.png`), fullPage: true })
    results.checks.push({ lock, solvedFromObservableTurn: true, probes: tested })
    if (lock < 4) await page.locator('[data-next]').click()
  }
  assert.equal((await state()).stage, 'finished')
  assert.ok(await page.locator('.personal-best').isVisible())
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('portfolio:lock:best')))
  assert.equal(saved.broken, 1)
  assert.ok(saved.seconds > 0)
  await page.locator('[data-next]').click()
  assert.equal((await state()).lock, 1)
  assert.equal((await state()).broken, 0)
  assert.equal((await state()).stage, 'playing')
  results.checks.push('Four-lock finish, time/broken stats, local best and replay reset')

  await page.getByRole('button', { name: 'Выключить вибрацию' }).click()
  const before = await page.evaluate(() => window.__haptics.length)
  await setAngle(70)
  await page.keyboard.down('Space')
  await page.waitForTimeout(550)
  await page.keyboard.up('Space')
  assert.equal(await page.evaluate(() => window.__haptics.length), before)
  assert.equal(await page.getByRole('button', { name: 'Включить звук' }).getAttribute('aria-pressed'), 'false')
  await page.getByRole('button', { name: 'Включить звук' }).click()
  assert.equal(await page.getByRole('button', { name: 'Выключить звук' }).getAttribute('aria-pressed'), 'true')
  await page.keyboard.down('Space')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal((await state()).held, false)
  assert.equal(await page.locator('[data-app="lock"]').getAttribute('data-paused'), 'true')
  assert.equal(await page.getByRole('button', { name: 'Включить звук' }).getAttribute('aria-pressed'), 'false')
  await page.keyboard.up('Space')
  results.checks.push('Haptics toggle; audio opt-in; blur releases input, pauses game and suspends sound')

  await page.reload()
  assert.ok(await page.locator('.personal-best').isVisible())
  assert.equal(await page.getByRole('button', { name: 'Включить вибрацию' }).getAttribute('aria-pressed'), 'false')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.screenshot({ path: resolve(output, 'reduced-motion.png'), fullPage: true })
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await desktopContext.addInitScript(() => { localStorage.setItem('portfolio:appearance', 'dark'); localStorage.setItem('portfolio:locale', 'ru') })
  await desktopContext.route('https://telegram.org/**', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
  const desktop = await desktopContext.newPage()
  desktop.on('pageerror', error => failures.push(String(error)))
  await desktop.goto(url)
  const desktopTorque = desktop.locator('[data-torque]')
  await desktopTorque.hover()
  await desktop.screenshot({ path: resolve(output, 'desktop-hover.png'), fullPage: true })
  await desktopTorque.focus()
  await desktop.keyboard.down('Space')
  await desktop.waitForTimeout(450)
  await desktop.screenshot({ path: resolve(output, 'desktop-selected-hover.png'), fullPage: true })
   const contrast = await desktopTorque.evaluate(element => {
     const values = color => color.match(/[\d.]+/g).map(Number)
     const luminance = color => values(color).slice(0, 3).map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
     const style = getComputedStyle(element), foreground = luminance(style.color), background = luminance(style.backgroundColor)
     return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05)
   })
   assert.ok(contrast >= 4.5, `selected torque hover contrast ${contrast}`)
  await desktop.keyboard.up('Space')
  await desktop.keyboard.press('Tab')
  const focus = await desktop.evaluate(() => { const style = getComputedStyle(document.activeElement); return { style: style.outlineStyle, width: style.outlineWidth } })
  assert.notEqual(focus.style, 'none')
  assert.notEqual(focus.width, '0px')
  await desktop.screenshot({ path: resolve(output, 'desktop-keyboard-focus.png'), fullPage: true })
  await desktopContext.close()
  results.checks.push('Fine pointer hover and held hover retain contrast; visible keyboard focus; final desktop PNGs')
  assert.equal(failures.length, 0, `browser errors: ${failures.join('\n')}`)
  results.checks.push('Best and haptic preference persist; reduced motion renders; zero browser errors')
  console.log(JSON.stringify({ passed: true, widths: results.widths.map(item => item.width), checks: results.checks.length, physicalTelegram: false }, null, 2))
} catch (error) {
  results.errors.push(String(error))
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  results.errors.push(...failures)
  await writeFile(resolve(app, '.qa/results.json'), JSON.stringify(results, null, 2))
  await browser.close()
  if (server) await new Promise(done => server.httpServer.close(done))
}
