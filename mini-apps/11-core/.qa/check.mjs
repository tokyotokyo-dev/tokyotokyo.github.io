import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const qa = dirname(fileURLToPath(import.meta.url))
const app = resolve(qa, '..'), root = resolve(app, '../..')
const require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('@playwright/test')
const ts = require('typescript')
const code = ts.transpile(await readFile(resolve(app, 'engine.ts'), 'utf8'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
const engine = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const screenshots = resolve(qa, 'screenshots')
await mkdir(screenshots, { recursive: true })
const results = []
function checked(name) { results.push(name); console.log(`PASS ${name}`) }

// The production engine is tested with ordinary attacks, without special application hooks.
assert.deepEqual(engine.restore(engine.freshGame()), engine.freshGame())
for (const bad of [null, {}, [], { ...engine.freshGame(), hp: -1 }, { ...engine.freshGame(), hp: NaN }, { ...engine.freshGame(), hp: 1 }, { ...engine.freshGame(), laser: 999 }, { ...engine.freshGame(), won: true }, { ...engine.freshGame(), bits: 50 }, { ...engine.freshGame(), elapsed: Infinity }]) assert.equal(engine.restore(bad), null)
let exact = engine.freshGame()
let layers = 0
while (!exact.won) {
  const before = exact.hp
  const result = engine.attack(exact, 'tap', 1)
  assert.equal(result.impact.damage, Math.min(before, engine.laserDamage(exact)))
  if (result.impact.broken) { layers++; assert.ok(result.impact.bonus > 0) }
  exact = result.game
  assert.ok(engine.restore(exact))
  exact = engine.buy(exact, 'laser')
}
assert.equal(layers, 12)
assert.equal(exact.damage, engine.HEALTH.flat().reduce((a, b) => a + b, 0))
assert.equal(engine.attack(exact, 'tap').game, exact)
assert.equal(engine.buy(engine.freshGame(), 'drones').drones, 0)
checked('engine: twelve breakable layers, damage caps, rewards, save validation, final victory')

const balance = []
for (const cps of [1, 2, 3]) {
  let game = engine.freshGame(), drone = 0, tap = 0, seed = 12345
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 }
  for (let tick = 0; tick < 9000 && !game.won; tick++) {
    const dt = .05; game.elapsed += dt; tap += dt; drone += dt
    if (tap >= 1 / cps) { tap -= 1 / cps; game = engine.attack(game, 'tap', random()).game }
    if (drone >= .85) { drone -= .85; for (let d = 0; d < game.drones && !game.won; d++) game = engine.attack(game, 'drone', 1).game }
    for (const kind of ['laser', 'drones', 'crit']) if (game[kind] < engine.LIMITS[kind] && game.bits >= engine.price(game, kind)) game = engine.buy(game, kind)
  }
  assert.ok(game.won)
  balance.push({ clicksPerSecond: cps, seconds: Math.round(game.elapsed), taps: game.taps })
}
assert.ok(balance[1].seconds >= 180 && balance[1].seconds <= 300)
checked('balance: normal 2 taps/second finishes in 3–5 minutes')

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const buildRoot = resolve(qa, 'build')
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const target = resolve(buildRoot, `.${path}`)
    if (!target.startsWith(buildRoot + '/') && !target.startsWith(buildRoot + '\\')) throw new Error('path outside build')
    const body = await readFile(target)
    res.writeHead(200, { 'content-type': mime[extname(target)] ?? 'application/octet-stream' }); res.end(body)
  } catch { res.writeHead(404); res.end('Not found') }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
const built = process.argv.includes('--built')
const target = built ? `http://127.0.0.1:${address.port}` : process.env.PORTFOLIO_TEST_URL ?? process.env.CORE_QA_URL ?? 'http://127.0.0.1:5180'
const targetUrl = new URL(target)
const url = targetUrl.pathname !== '/' ? target : new URL('/mini-apps/11-core/index.html', target).href
const browser = await chromium.launch({ headless: true, channel: process.env.CORE_QA_BROWSER ?? 'chrome' })
const errors = []
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'dark' })
await context.route('https://telegram.org/**', route => route.abort())
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
const get = () => page.locator('.core-app').evaluate(el => Object.fromEntries(Object.entries(el.dataset).map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : Number(v)])))
const hit = () => page.getByRole('button', { name: 'Ударить по ядру', exact: true })
const tapBatch = async (n = 8) => page.evaluate(count => {
  const button = document.querySelector('.core-hit')
  for (let i = 0; i < count; i++) button.click()
}, n)
try {
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.title(), 'Взломщик ядра')
  await page.waitForTimeout(200)
  assert.equal((await get()).elapsed, 0)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: resolve(screenshots, `initial-${width}.png`), fullPage: true })
    const layout = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button, .lab-back, summary')].filter(el => el.getBoundingClientRect().height > 0)
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        escaped: controls.filter(el => { const b = el.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth + 1 }).map(el => el.textContent),
        small: controls.filter(el => { const b = el.getBoundingClientRect(); return b.height < 44 || b.width < 44 }).map(el => el.textContent),
        clipped: [...document.querySelectorAll('.core-upgrade, .core-upgrade button, .core-route li')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent),
      }
    })
    assert.equal(layout.overflow, false, `overflow at ${width}`)
    assert.deepEqual(layout.escaped, [], `escaped controls at ${width}`)
    assert.deepEqual(layout.small, [], `touch targets at ${width}`)
    assert.deepEqual(layout.clipped, [], `clipped controls at ${width}`)
  }
  checked('production render: 320/390/768/1440, all control bounds, 44px targets, no clipped upgrade controls')
  await page.setViewportSize({ width: 390, height: 844 })
  await hit().click()
  const first = await get()
  assert.ok(first.damage >= 10 && first.bits > 0)
  await hit().focus(); await page.keyboard.press('Space')
  assert.equal((await get()).taps, first.taps + 1)
  checked('pointer hit and keyboard Space each cause real damage and earn bits')

  while ((await get()).bits < 120) await tapBatch(5)
  const laserButton = page.locator('[data-upgrade="laser"] button')
  const contrast = () => laserButton.evaluate(el => {
    const css = getComputedStyle(el)
    const lum = color => {
      const values = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 })
      return values[0] * .2126 + values[1] * .7152 + values[2] * .0722
    }
    const a = lum(css.color), b = lum(css.backgroundColor)
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
  })
  assert.ok(await contrast() >= 4.5)
  await page.setViewportSize({ width: 1440, height: 900 })
  await laserButton.hover()
  assert.ok(await contrast() >= 4.5)
  await page.screenshot({ path: resolve(screenshots, 'upgrade-hover-1440.png'), fullPage: true })
  await page.getByRole('button', { name: 'Включить звук', exact: true }).click()
  await page.getByRole('button', { name: 'Выключить звук', exact: true }).hover()
  await page.screenshot({ path: resolve(screenshots, 'selected-hover-1440.png'), fullPage: true })
  await page.getByRole('button', { name: 'Выключить звук', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  checked('enabled upgrade text contrast passes 4.5:1 before/after hover; selected sound hover captured')
  await page.locator('[data-upgrade="drones"] button').click()
  assert.equal((await get()).drones, 1)
  const beforeDrone = await get()
  await page.waitForTimeout(1100)
  const afterDrone = await get()
  assert.ok(afterDrone.damage > beforeDrone.damage)
  assert.equal(afterDrone.taps, beforeDrone.taps)
  assert.equal(await page.locator('.core-drone-orbit').count(), 1)
  checked('drone purchase renders an orbiting drone and inflicts automatic damage without taps')

  await page.getByRole('button', { name: 'Пауза', exact: true }).click()
  const frozen = await get()
  await page.waitForTimeout(1050)
  assert.equal((await get()).damage, frozen.damage)
  assert.equal((await get()).elapsed, frozen.elapsed)
  assert.ok(await hit().isDisabled())
  await page.screenshot({ path: resolve(screenshots, 'pause-390.png'), fullPage: true })
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal((await get()).damage, frozen.damage)
  assert.equal((await get()).hp, frozen.hp)
  assert.equal((await get()).paused, true)
  await page.getByRole('button', { name: 'Продолжить взлом', exact: true }).click()
  assert.equal((await get()).paused, false)
  checked('pause freezes damage/time; reload restores the exact progress paused; resume works')

  for (let i = 0; i < 500 && !(await get()).won; i++) {
    await tapBatch(8)
    for (const kind of ['laser', 'drones', 'crit']) {
      const button = page.locator(`[data-upgrade="${kind}"] button`)
      if (await button.isEnabled()) await button.click()
    }
    const g = await get()
    if (g.core === 2 && !results.includes('screenshot-active')) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.locator('[data-upgrade="laser"] button').hover()
      await page.screenshot({ path: resolve(screenshots, 'active-hover-1440.png'), fullPage: true })
      await page.setViewportSize({ width: 320, height: 900 })
      await page.screenshot({ path: resolve(screenshots, 'active-320.png'), fullPage: true })
      await page.setViewportSize({ width: 390, height: 844 })
      results.push('screenshot-active')
    }
  }
  const victory = await get()
  assert.equal(victory.won, true)
  assert.equal(victory.core, 3)
  assert.equal(victory.hp, 0)
  assert.equal(victory.damage, engine.HEALTH.flat().reduce((a, b) => a + b, 0))
  assert.ok(victory.crits > 0 && victory.laser > 0 && victory.crit > 0)
  await page.getByRole('heading', { name: 'Доступ получен' }).waitFor()
  assert.equal(await page.locator('.core-effects .core-damage').count(), 0)
  await page.screenshot({ path: resolve(screenshots, 'victory-390.png'), fullPage: true })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.screenshot({ path: resolve(screenshots, 'victory-320.png'), fullPage: true })
  await page.getByRole('button', { name: 'Взломать ещё раз', exact: true }).click()
  const replay = await get()
  assert.equal(replay.won, false); assert.equal(replay.damage, 0); assert.equal(replay.bits, 0); assert.equal(replay.core, 1); assert.equal(replay.drones, 0)
  checked('all upgrades purchased through UI; full three-core victory, accurate total damage, crit statistics, replay resets')

  await hit().click()
  const beforeRestart = await get()
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  assert.equal((await get()).damage, beforeRestart.damage)
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click()
  await page.getByRole('button', { name: 'Сбросить прогресс', exact: true }).click()
  assert.equal((await get()).damage, 0)
  assert.equal((await get()).elapsed, 0)
  await page.getByRole('button', { name: 'Включить звук', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: 'Выключить звук', exact: true }).getAttribute('aria-pressed'), 'true')
  await hit().click()
  checked('restart requires confirmation, cancel preserves progress, sound is opt-in and works without runtime errors')

  const reducedContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true, colorScheme: 'dark' })
  await reducedContext.route('https://telegram.org/**', route => route.abort())
  const reducedPage = await reducedContext.newPage()
  reducedPage.on('pageerror', error => errors.push(error.message))
  await reducedPage.goto(url, { waitUntil: 'networkidle' })
  const animations = await reducedPage.locator('.core-ring, .core-turbine').evaluateAll(els => els.map(el => getComputedStyle(el).animationName))
  assert.ok(animations.every(name => name === 'none'))
  await reducedPage.getByRole('button', { name: 'Ударить по ядру', exact: true }).tap()
  assert.ok(Number(await reducedPage.locator('.core-app').getAttribute('data-damage')) > 0)
  await reducedPage.screenshot({ path: resolve(screenshots, 'touch-reduced-390.png'), fullPage: true })
  // Inject on the next document: the current page correctly saves during pagehide.
  await reducedPage.addInitScript(() => localStorage.setItem('portfolio:core-v1', JSON.stringify({ version: 1, hp: -100, bits: 1e99 })))
  await reducedPage.reload({ waitUntil: 'networkidle' })
  assert.equal(await reducedPage.locator('.core-app').getAttribute('data-hp'), '600')
  await reducedPage.getByRole('status').filter({ hasText: 'Сохранение повреждено' }).waitFor()
  checked('touch input, reduced-motion stationary rings, corrupted save rejection')
  await reducedContext.close()
  assert.deepEqual(errors, [])
  const report = { url, productionBuild: built || targetUrl.port === '4180', passed: results.filter(s => s !== 'screenshot-active'), balance, screenshots, runtimeErrors: errors, limitations: ['Browser emulation only; physical Telegram WebView, audio output and haptics require device verification.'] }
  await writeFile(resolve(qa, 'results.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ checks: report.passed.length, balance, screenshots }, null, 2))
} finally {
  await browser.close()
  await new Promise(resolve => server.close(resolve))
}
