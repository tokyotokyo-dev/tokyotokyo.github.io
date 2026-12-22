import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const app = resolve(here, '..'), root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const ts = requireBase('typescript')
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const { chromium } = requireBase('@playwright/test')
await mkdir(here, { recursive: true })
const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile)
assert.equal(config.error, undefined)
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const program = ts.createProgram(['main.tsx', 'engine.ts', 'render.ts', 'audio.ts'].map(f => resolve(app, f)), { ...parsed.options, incremental: false, noEmit: true })
const diagnostics = ts.getPreEmitDiagnostics(program)
if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCurrentDirectory: () => root, getCanonicalFileName: f => f, getNewLine: () => '\n' }))
console.log('Strict TypeScript: passed (maze and imported shared code only)')
await writeFile(resolve(here, 'engine.mjs'), ts.transpileModule(await readFile(resolve(app, 'engine.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText)
const { generateMaze, findRoute, distances, neighbors, indexOf, move, parseCode, encodeCode, castRay, hasLineOfSight, SIZES } = await import(pathToFileURL(resolve(here, 'engine.mjs')).href)
let verified = 0
const turns = { low: 0, normal: 0, high: 0 }, branching = { low: 0, normal: 0, high: 0 }
for (const size of Object.keys(SIZES)) for (const branches of Object.keys(turns)) for (const seed of [0, 1, 6057, 77881, 0xffffffff]) {
  const settings = { size, branches, seed }, maze = generateMaze(settings), d = distances(maze, maze.start)
  const floors = maze.walls.flatMap((wall, i) => wall ? [] : [{ x: i % maze.width, y: Math.floor(i / maze.width) }])
  assert.equal(floors.length, SIZES[size] ** 2 * 2 - 1)
  assert(floors.every(p => d[indexOf(maze, p)] >= 0), 'Every floor is connected')
  assert.equal(floors.reduce((n, p) => n + neighbors(maze, p).length, 0) / 2, floors.length - 1, 'Perfect maze has no cycles')
  assert.deepEqual(generateMaze(settings), maze, 'Seed is deterministic')
  assert.deepEqual(parseCode(encodeCode(settings)), settings)
  assert.deepEqual(parseCode(`https://example.test/play/#maze=${encodeCode(settings)}`), settings)
  for (let k = 0; k < maze.width; k++) {
    assert.equal(maze.walls[k], 1); assert.equal(maze.walls[(maze.height - 1) * maze.width + k], 1)
    assert.equal(maze.walls[k * maze.width], 1); assert.equal(maze.walls[k * maze.width + maze.width - 1], 1)
  }
  const route = findRoute(maze)
  assert.deepEqual(route[0], maze.start); assert.deepEqual(route.at(-1), maze.exit)
  assert.equal(route.length - 1, d[indexOf(maze, maze.exit)])
  for (let i = 1; i < route.length - 1; i++) if (route[i + 1].x - route[i].x !== route[i].x - route[i - 1].x || route[i + 1].y - route[i].y !== route[i].y - route[i - 1].y) turns[branches]++
  branching[branches] += floors.filter(p => neighbors(maze, p).length >= 3).length
  let p = maze.start
  for (const next of route.slice(1)) {
    const direction = next.x > p.x ? 'right' : next.x < p.x ? 'left' : next.y > p.y ? 'down' : 'up'
    p = move(maze, p, direction); assert.deepEqual(p, next)
  }
  verified++
}
assert(turns.high > turns.low * 1.5, 'Branch setting substantially changes corridor topology')
assert(branching.high > branching.normal && branching.normal > branching.low, 'Branch choices increase actual junction counts')
const fixture = { seed: 0, size: 'small', branches: 'normal', width: 5, height: 5, walls: [1,1,1,1,1, 1,0,1,0,1, 1,0,1,0,1, 1,0,0,0,1, 1,1,1,1,1], start: { x: 1, y: 1 }, exit: { x: 3, y: 1 } }
assert.equal(hasLineOfSight(fixture, { x: 1.5, y: 1.5 }, { x: 3.5, y: 1.5 }), false, 'Light cannot pass through wall')
assert.equal(hasLineOfSight(fixture, { x: 1.5, y: 1.5 }, { x: 1.5, y: 3.5 }), true)
assert.deepEqual(castRay(fixture, { x: 1.5, y: 1.5 }, 0, 6), { x: 2, y: 1.5 })
assert.equal(hasLineOfSight(fixture, { x: 1.5, y: 1.5 }, { x: 3.5, y: 3.5 }), false, 'No diagonal corner leak')
for (const code of ['', 'T1-XX-123', 'T1-SN-1Z141Z4', 'T1-SN--1', 'T1-SN-2<script>', 'https://example.test/#invalid', 'T2-SN-0', 'T1-SN-☃']) assert.equal(parseCode(code), null)
console.log(`Engine: ${verified} connected perfect mazes; LOS/corner occlusion; invalid codes; topology ${JSON.stringify({ turns, branching })}`)

const aliases = ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') }))
const viteConfig = { configFile: false, root: app, envFile: false, publicDir: false, cacheDir: resolve(here, 'vite-cache'), plugins: [react()], resolve: { alias: aliases, dedupe: ['react', 'react-dom'] }, build: { outDir: resolve(here, 'dist'), emptyOutDir: true }, logLevel: 'warn' }
await build(viteConfig)
console.log('Isolated production build: passed (.qa/dist)')
const isolated = process.argv.includes('--isolated')
const server = isolated ? await preview({ ...viteConfig, preview: { host: '127.0.0.1', port: 5280, strictPort: true } }) : null
const configuredUrl = new URL(process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5180/mini-apps/20-maze/')
if (configuredUrl.pathname === '/') configuredUrl.pathname = '/mini-apps/20-maze/'
let browser
const errors = [], results = { engineMazes: verified, topology: { turns, branching }, widths: [], scenarios: [] }
try {
  browser = await chromium.launch({ headless: true, channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.route('https://telegram.org/**', route => route.abort())
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  const url = isolated ? 'http://127.0.0.1:5280/' : configuredUrl.href
  await page.goto(`${url}?preview=1`)
  const game = page.locator('.maze-app')
  await page.locator('canvas').waitFor()
  await page.waitForFunction(() => document.querySelector('canvas')?.width > 10)
  assert.equal(await game.getAttribute('data-state'), 'ready')
  assert.equal(await game.getAttribute('data-audio'), 'off')
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 })
    await page.screenshot({ path: resolve(here, `ready-${width}.png`), fullPage: true })
    const layout = await page.evaluate(() => {
      const invalid = Array.from(document.querySelectorAll('button, summary, input, .lab-back')).filter(el => {
        if (el.closest('details:not([open])') && el.tagName !== 'SUMMARY') return false
        const hit = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.closest('label') : el
        const r = hit.getBoundingClientRect(), s = getComputedStyle(el)
        if (r.width === 0 || r.height === 0 || s.display === 'none' || s.visibility === 'hidden') return false
        return r.left < -1 || r.right > innerWidth + 1 || r.width < 43.9 || r.height < 43.9
      }).map(el => ({ text: el.getAttribute('aria-label') ?? el.textContent, rect: el.getBoundingClientRect().toJSON() }))
      return { width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth, invalid }
    })
    assert.equal(layout.overflow, false); assert.deepEqual(layout.invalid, [])
    results.widths.push(layout)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('start').click()
  assert.equal(await game.getAttribute('data-state'), 'playing')
  await page.keyboard.press('Space')
  assert.equal(await game.getAttribute('data-marks'), '1')
  await page.getByRole('button', { name: 'Метка крест', exact: true }).click()
  await page.getByTestId('place-mark').click()
  assert.equal(await game.getAttribute('data-marks'), '1')
  await page.getByTestId('place-mark').click()
  assert.equal(await game.getAttribute('data-marks'), '0')
  await page.getByTestId('place-mark').click()
  await page.locator('canvas').focus()
  const settings = { seed: Number(await game.getAttribute('data-seed')), size: await game.getAttribute('data-size'), branches: await game.getAttribute('data-branches') }
  const maze = generateMaze(settings), route = findRoute(maze)
  const keyBetween = (a, b) => b.x > a.x ? 'ArrowRight' : b.x < a.x ? 'ArrowLeft' : b.y > a.y ? 'ArrowDown' : 'ArrowUp'
  const heldDirection = keyBetween(route[0], route[1])
  const stepsBeforeHold = Number(await game.getAttribute('data-steps'))
  await page.keyboard.down(heldDirection)
  await page.waitForTimeout(30)
  const stepsAfterPress = Number(await game.getAttribute('data-steps'))
  assert.equal(stepsAfterPress, stepsBeforeHold + 1, 'A new key press produces exactly one immediate step')
  await page.waitForTimeout(700)
  assert.equal(Number(await game.getAttribute('data-steps')), stepsAfterPress, 'Holding a direction cannot trigger automatic multi-cell movement')
  await page.keyboard.up(heldDirection)
  results.scenarios.push('Held keyboard direction stays at one step; no timed repeat')
  // Sample the rendered surface, independently choosing floor centres hidden by a wall.
  const occlusionSamples = maze.walls.flatMap((wall, i) => {
    const p = { x: i % maze.width, y: Math.floor(i / maze.width) }
    // Avoid a ray exactly grazing a wall corner: rasterisation legitimately lights pixels on its open side.
    const fullyShadowed = [[.35, .35], [.65, .35], [.35, .65], [.65, .65]].every(([dx, dy]) => !hasLineOfSight(maze, { x: route[1].x + .5, y: route[1].y + .5 }, { x: p.x + dx, y: p.y + dy }))
    return !wall && Math.hypot(p.x - route[1].x, p.y - route[1].y) < 2.5 && fullyShadowed ? [p] : []
  })
  await page.waitForTimeout(80)
  const darkPixels = await page.locator('canvas').evaluate((el, points) => {
    const rect = el.getBoundingClientRect(), dpr = el.width / rect.width
    const cell = Math.max(42, Math.min(112, rect.width / 6.2, rect.height / 6.5))
    const player = { x: Number(document.querySelector('.maze-app').dataset.playerX), y: Number(document.querySelector('.maze-app').dataset.playerY) }
    return points.map(p => {
      const x = Math.round((rect.width / 2 + (p.x - player.x) * cell) * dpr), y = Math.round((rect.height / 2 + (p.y - player.y) * cell) * dpr)
      return { p, rgb: Array.from(el.getContext('2d').getImageData(x, y, 1, 1).data).slice(0, 3) }
    })
  }, occlusionSamples)
  assert(darkPixels.length > 0, 'Have a real wall-occluded floor to sample')
  assert(darkPixels.every(p => Math.max(...p.rgb) <= 14), `Occluded floors stay dark: ${JSON.stringify(darkPixels)}`)
  const watcherCell = await page.locator('canvas').getAttribute('data-watcher-cell')
  assert.notEqual(watcherCell, null, 'A watcher is placed on a visible floor cell')
  const watcherPixel = await page.locator('canvas').evaluate((el, probe) => {
    const rect = el.getBoundingClientRect(), dpr = el.width / rect.width
    const cell = Math.max(42, Math.min(112, rect.width / 6.2, rect.height / 6.5))
    const player = { x: Number(document.querySelector('.maze-app').dataset.playerX), y: Number(document.querySelector('.maze-app').dataset.playerY) }
    const x = Math.round((rect.width / 2 + (probe.x - player.x) * cell) * dpr)
    const y = Math.round((rect.height / 2 + (probe.y - player.y) * cell) * dpr)
    return Array.from(el.getContext('2d').getImageData(x, y, 1, 1).data).slice(0, 3)
  }, { x: Number(watcherCell) % maze.width, y: Math.floor(Number(watcherCell) / maze.width) })
  assert(Math.max(...watcherPixel) < 40, `Watcher body is visible over the lit floor: ${JSON.stringify(watcherPixel)}`)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.waitForTimeout(80)
  const detailPixels = await page.locator('canvas').evaluate(el => {
    const r = el.getBoundingClientRect(), dpr = el.width / r.width
    const point = (x, y) => Array.from(el.getContext('2d').getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data).slice(0, 3)
    return { outsideMap: [point(r.width * .05, r.height * .5), point(r.width * .95, r.height * .5), point(r.width * .5, r.height * .05), point(r.width * .5, r.height * .95)] }
  })
  assert(detailPixels.outsideMap.flat().some(channel => channel > 14), `Peripheral environment must have visible detail: ${JSON.stringify(detailPixels)}`)
  results.scenarios.push({ outsideMapDetail: detailPixels.outsideMap, hiddenFloorsRemainDark: darkPixels.map(p => p.rgb), watcherCell, watcherPixel })
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 })
    await page.screenshot({ path: resolve(here, `playing-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(1100)
  assert(Number(await game.getAttribute('data-elapsed')) >= 1, 'Active game clock advances')
  await page.getByRole('button', { name: 'Пауза', exact: true }).click()
  const seconds = await game.getAttribute('data-elapsed')
  await page.locator('canvas').focus(); await page.keyboard.press(keyBetween(route[1], route[2]))
  assert.equal(await game.getAttribute('data-steps'), '1')
  await page.waitForTimeout(1150)
  assert.equal(await game.getAttribute('data-elapsed'), seconds)
  await page.screenshot({ path: resolve(here, 'paused-390.png'), fullPage: true })
  await page.getByTestId('start').click()
  await page.getByRole('button', { name: 'Включить звук', exact: true }).click()
  await page.locator('canvas').focus()
  for (let i = 2; i < route.length; i++) await page.keyboard.press(keyBetween(route[i - 1], route[i]))
  await page.waitForFunction(() => document.querySelector('.maze-app')?.getAttribute('data-state') === 'won')
  assert.equal(Number(await game.getAttribute('data-steps')), route.length - 1)
  assert.equal(await page.locator('canvas').getAttribute('data-exit-visible'), 'true')
  assert.equal(await game.getAttribute('data-audio'), 'suspended')
  await page.screenshot({ path: resolve(here, 'won-390.png'), fullPage: true })
  results.scenarios.push(`BFS completed with ${route.length - 1} real keyboard moves, mark replace/remove, pause clock, audio suspension`)
  results.scenarios.push({ wallOcclusionPixels: darkPixels })
  await page.getByTestId('retry').click()
  assert.equal(await game.getAttribute('data-seed'), String(settings.seed)); assert.equal(await game.getAttribute('data-steps'), '0'); assert.equal(await game.getAttribute('data-marks'), '0')
  await page.locator('summary').last().click()
  await page.locator('#maze-code').fill('T1-SN-1Z141Z4')
  await page.getByRole('button', { name: 'Открыть', exact: true }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await game.getAttribute('data-seed'), String(settings.seed))
  const shared = { seed: 934810, size: 'medium', branches: 'high' }, sharedCode = encodeCode(shared)
  await page.locator('#maze-code').fill(`${url}#maze=${sharedCode}`)
  await page.getByRole('button', { name: 'Открыть', exact: true }).click()
  assert.equal(await game.getAttribute('data-seed'), String(shared.seed)); assert.equal(await game.getAttribute('data-size'), shared.size); assert.equal(await game.getAttribute('data-branches'), shared.branches)
  await page.locator('summary').last().click()
  await page.getByRole('button', { name: 'Скопировать код', exact: true }).click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sharedCode)
  await page.getByRole('button', { name: 'Скопировать ссылку', exact: true }).click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert.deepEqual(parseCode(copied), shared); assert(!copied.includes('preview='))
  results.scenarios.push('Same-seed retry clears attempt; invalid seed rejected; full link imports settings; code and URL copy agree')
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 })
    await page.locator('summary').first().click()
    await page.screenshot({ path: resolve(here, `settings-${width}.png`), fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    const selected = page.getByRole('button', { name: 'Малый', exact: true })
    await selected.click(); await selected.hover()
    const contrast = await selected.evaluate(el => ({ foreground: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }))
    results.scenarios.push(`Selected hover at ${width}: ${JSON.stringify(contrast)}`)
    await page.locator('summary').first().click()
  }
  await page.locator('summary').first().click()
  await page.getByRole('button', { name: 'Большой', exact: true }).click()
  await page.getByRole('button', { name: 'Редкие', exact: true }).click()
  await page.getByRole('button', { name: 'Создать лабиринт', exact: true }).click()
  assert.equal(await game.getAttribute('data-size'), 'large'); assert.equal(await game.getAttribute('data-branches'), 'low'); assert.notEqual(await game.getAttribute('data-seed'), String(shared.seed))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.screenshot({ path: resolve(here, 'reduced-1440.png'), fullPage: true })
  results.scenarios.push('Size and branch controls create a new deterministic map; reduced motion capture')
  // Persistence in a normal, non-preview browser session, then restore with no automatic sound.
  await page.goto(copied)
  await page.getByTestId('start').click(); await page.getByTestId('place-mark').click()
  await page.reload()
  assert.equal(await game.getAttribute('data-marks'), '1'); assert.equal(await game.getAttribute('data-state'), 'paused'); assert.equal(await game.getAttribute('data-audio'), 'off')
  results.scenarios.push('Reload restores marks/position as paused; no audio autoplay')
  await page.getByTestId('start').click()
  const restoredMaze = generateMaze(shared), nextCell = neighbors(restoredMaze, restoredMaze.start)[0]
  const nextDirection = keyBetween(restoredMaze.start, nextCell)
  const stick = await page.getByTestId('joystick').boundingBox()
  const dx = nextDirection === 'ArrowLeft' ? -22 : nextDirection === 'ArrowRight' ? 22 : 0
  const dy = nextDirection === 'ArrowUp' ? -22 : nextDirection === 'ArrowDown' ? 22 : 0
  await page.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2)
  await page.mouse.down(); await page.mouse.move(stick.x + stick.width / 2 + dx, stick.y + stick.height / 2 + dy)
  await page.waitForTimeout(150); await page.mouse.up()
  assert(Number(await game.getAttribute('data-steps')) >= 1, 'Pointer capture joystick moves player')
  const touch = await browser.newContext({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true })
  await touch.route('https://telegram.org/**', route => route.abort())
  const phone = await touch.newPage(); await phone.goto(`${url}?preview=1`)
  await phone.getByTestId('start').tap(); await phone.getByTestId('place-mark').tap()
  assert.equal(await phone.locator('.maze-app').getAttribute('data-marks'), '1')
  const touchMaze = generateMaze(settings), touchNext = neighbors(touchMaze, touchMaze.start)[0]
  const touchKey = keyBetween(touchMaze.start, touchNext)
  const touchDirection = { ArrowLeft: 'Влево', ArrowRight: 'Вправо', ArrowUp: 'Вверх', ArrowDown: 'Вниз' }[touchKey]
  await phone.getByRole('button', { name: touchDirection, exact: true }).tap()
  assert.equal(await phone.locator('.maze-app').getAttribute('data-steps'), '1')
  await phone.screenshot({ path: resolve(here, 'touch-320.png'), fullPage: true })
  await touch.close()
  await page.bringToFront()
  if (await game.getAttribute('data-state') === 'playing') await page.getByRole('button', { name: 'Пауза', exact: true }).click()
  await page.evaluate(() => { localStorage.setItem('portfolio:maze-attempt-v1', JSON.stringify({ code: 12 })); history.replaceState(null, '', location.pathname) })
  await page.reload()
  assert.equal(await game.getAttribute('data-state'), 'ready')
  results.scenarios.push('Captured joystick drag, real emulated touch taps at 320, corrupt local-save fallback')
  assert.deepEqual(errors, [])
  await writeFile(resolve(here, 'results.json'), JSON.stringify({ ...results, pageErrors: errors, checkedAt: new Date().toISOString() }, null, 2))
  console.log(`Browser: ${results.scenarios.length} evidence records, four widths, zero page errors. Screenshots in ${here}`)
} finally {
  await browser?.close()
  if (server) await new Promise(resolveClose => server.httpServer.close(resolveClose))
}
