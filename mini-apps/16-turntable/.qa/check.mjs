import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawn, spawnSync } from 'node:child_process'

const qa = dirname(fileURLToPath(import.meta.url))
const app = resolve(qa, '..')
const root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const { chromium } = requireBase('playwright')
const deps = resolve(root, 'base/node_modules')
const outDir = resolve(qa, 'dist')
const screenshots = resolve(qa, 'screenshots')
const local = process.argv.includes('--local')
const requestedURL = new URL(process.env.PORTFOLIO_TEST_URL ?? 'http://127.0.0.1:5180')
if (requestedURL.pathname === '/') requestedURL.pathname = '/mini-apps/16-turntable/'
await mkdir(screenshots, { recursive: true })

// Only this app is type-checked and built. All artifacts stay in its folder.
const typed = spawnSync(process.execPath, [resolve(deps, 'typescript/bin/tsc'), '-p', resolve(qa, 'tsconfig.json')], { cwd: app, encoding: 'utf8' })
assert.equal(typed.status, 0, typed.stdout + typed.stderr)
const config = {
  configFile: false, root: app, publicDir: false, base: './', envFile: false,
  plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(deps, name).replaceAll('\\', '/') })), dedupe: ['react', 'react-dom'] },
  build: { outDir, emptyOutDir: true },
  preview: { host: '127.0.0.1', port: Number(process.env.TURNTABLE_QA_PORT ?? 4266), strictPort: true },
}
if (local) await build(config)
const server = local ? await preview(config) : null
const testURL = local ? `http://127.0.0.1:${config.preview.port}/` : requestedURL.href
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const issues = []
page.on('pageerror', error => issues.push(error.message))
await page.route('https://telegram.org/**', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
const report = { app: 'Turntable', production: local || requestedURL.port === '4180', testURL, assertions: [], viewports: [], audio: {} }
const ok = (name, condition, detail = '') => { assert.ok(condition, `${name}: ${detail}`); report.assertions.push({ name, detail }) }
const deck = letter => page.locator(`[data-deck="${letter}"]`)
const number = async (locator, name) => Number(await locator.getAttribute(`data-${name}`))
const setRange = async (selector, value) => { await page.locator(selector).evaluate((element, next) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(element, String(next)); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }))
}, value); await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))) }
const waitStatus = (letter, status) => page.waitForFunction(({ letter, status }) => document.querySelector(`[data-deck="${letter}"]`)?.getAttribute('data-status') === status, { letter, status })
const waitRate = (letter, rate) => page.waitForFunction(({ letter, rate }) => Math.abs(Number(document.querySelector(`[data-deck="${letter}"]`)?.getAttribute('data-rate')) - rate) < .02, { letter, rate })
const waitProgress = (letter, position) => page.waitForFunction(({ letter, position }) => Number(document.querySelector(`[data-deck="${letter}"]`)?.getAttribute('data-unwrapped')) > position + .12, { letter, position })

function wav() {
  const sampleRate = 22050, length = sampleRate * 2
  const buffer = Buffer.alloc(44 + length * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(length * 2, 40)
  for (let i = 0; i < length; i++) buffer.writeInt16LE(Math.round(Math.sin(i / sampleRate * Math.PI * 2 * 330) * 12000), 44 + i * 2)
  return buffer
}

try {
  await page.goto(testURL, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await setRange('[data-seek="A"]', 400)
  ok('Seek before audio initialization retains the chosen position', Math.abs(await number(deck('A'), 'position') - 4) < .02)
  await page.locator('[data-play="A"]').click()
  await waitStatus('A', 'playing'); await waitRate('A', 1)
  await waitProgress('A', 4)
  ok('A plays real audio', await number(deck('A'), 'energy') > .001)
  ok('B remains independently paused', await number(deck('B'), 'position') === 0 && await deck('B').getAttribute('data-status') === 'paused')
  await setRange('[data-pitch="A"]', 12)
  await waitRate('A', 1.12)
  ok('Pitch changes render-thread rate to +12%', Math.abs(await number(deck('A'), 'rate') - 1.12) < .001)
  await page.locator('[data-play="B"]').click(); await waitStatus('B', 'playing'); await waitRate('B', 1)
  await setRange('[data-crossfader]', 0)
  ok('Crossfader hard left', Math.abs(await number(deck('A'), 'gain') - 1) < .0001 && await number(deck('B'), 'gain') < .0001)
  await setRange('[data-crossfader]', 1)
  ok('Crossfader hard right', Math.abs(await number(deck('B'), 'gain') - 1) < .0001 && await number(deck('A'), 'gain') < .0001)
  await setRange('[data-crossfader]', .5)
  ok('Equal-power center', Math.abs((await number(deck('A'), 'gain')) ** 2 + (await number(deck('B'), 'gain')) ** 2 - 1) < .00001)
  await setRange('[data-tone="B"]', 70)
  ok('Tone control accepts high-pass setting', await page.locator('[data-tone="B"]').inputValue() === '70')
  await setRange('[data-tone="B"]', 0)

  const wheel = page.locator('[data-wheel="A"]')
  const bounds = await wheel.boundingBox()
  const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2, radius = bounds.width * .35
  await page.mouse.move(cx + radius, cy); await page.mouse.down(); await waitStatus('A', 'scratching')
  const scratchStart = await number(deck('A'), 'unwrapped')
  let minimumRate = 0, reverseEnergy = 0
  for (let i = 1; i <= 24; i++) {
    const angle = -i / 24 * Math.PI * 1.6
    await page.mouse.move(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
    await page.waitForTimeout(22)
    minimumRate = Math.min(minimumRate, await number(deck('A'), 'rate'))
    reverseEnergy = Math.max(reverseEnergy, await number(deck('A'), 'energy'))
  }
  const scratchEnd = await number(deck('A'), 'unwrapped')
  const reverseFrames = await number(deck('A'), 'reverse-frames')
  ok('Counterclockwise scratch actually reads backwards', scratchEnd < scratchStart - .9 && reverseFrames > 3000 && minimumRate < -.1, JSON.stringify({ scratchStart, scratchEnd, reverseFrames, minimumRate }))
  ok('Reverse scratch produces audio samples', reverseEnergy > .005, `peak block RMS ${reverseEnergy}`)
  await page.mouse.up(); await waitStatus('A', 'playing'); await waitRate('A', 1.12)
  const resumed = await number(deck('A'), 'unwrapped'); await waitProgress('A', resumed)
  ok('Scratch release resumes pitched transport', await number(deck('A'), 'unwrapped') > resumed)
  report.audio = { scratchStart, scratchEnd, reverseFrames, minimumRate, reverseEnergy }

  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'paused'); await waitRate('A', 0)
  const paused = await number(deck('A'), 'unwrapped')
  await page.waitForTimeout(160)
  ok('Pause freezes A while B plays', Math.abs(await number(deck('A'), 'unwrapped') - paused) < .02 && await deck('B').getAttribute('data-status') === 'playing')
  const oldWaveform = await page.locator('[data-waveform="A"] path').getAttribute('d')
  await page.locator('[data-upload="A"]').setInputFiles({ name: 'qa-tone.wav', mimeType: 'audio/wav', buffer: wav() })
  await page.locator('[data-track-name="A"]').filter({ hasText: 'qa-tone' }).waitFor()
  ok('Uploaded WAV updates real waveform', await page.locator('[data-waveform="A"] path').getAttribute('d') !== oldWaveform)
  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'playing'); await waitRate('A', 1.12)
  await waitProgress('A', 0)
  ok('Uploaded WAV plays through signed reader', await number(deck('A'), 'energy') > .05)
  await page.locator('[data-play="B"]').click(); await waitStatus('B', 'paused'); await waitRate('B', 0)
  await setRange('[data-crossfader]', 0)
  await page.waitForTimeout(80)
  let openLevel = 0
  for (let i = 0; i < 6; i++) { openLevel += await number(page.locator('.turntable-app'), 'output-level'); await page.waitForTimeout(16) }
  await setRange('[data-tone="A"]', 100)
  await page.waitForTimeout(160)
  let filteredLevel = 0
  for (let i = 0; i < 6; i++) { filteredLevel += await number(page.locator('.turntable-app'), 'output-level'); await page.waitForTimeout(16) }
  ok('High-pass changes the actual audio output', openLevel > .1 && filteredLevel < openLevel * .12, JSON.stringify({ openLevel, filteredLevel }))
  await setRange('[data-tone="A"]', 0); await setRange('[data-crossfader]', .5)
  await page.locator('[data-play="A"]').click()
  await waitStatus('A', 'paused'); await waitStatus('B', 'paused')
  await page.locator('[data-pad="stab"]').click()
  await page.waitForFunction(() => Number(document.querySelector('.turntable-app')?.getAttribute('data-pads-played')) >= 1)
  let padLevel = 0
  for (let i = 0; i < 7; i++) { padLevel = Math.max(padLevel, await number(page.locator('.turntable-app'), 'output-level')); await page.waitForTimeout(15) }
  ok('Pad creates audible output with both decks paused', padLevel > .003, `output RMS ${padLevel}`)
  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'playing')
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForFunction(() => document.querySelector('.turntable-app')?.getAttribute('data-audio') === 'suspended')
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
  await waitStatus('A', 'paused')
  ok('Visibility handler suspends context and stops transport', await page.locator('.turntable-app').getAttribute('data-audio') === 'suspended')
  await page.getByRole('button', { name: 'Вернуть встроенную запись A' }).click()
  await page.locator('[data-track-name="A"]').filter({ hasText: titlesForQA('A') }).waitFor()
  await page.getByRole('button', { name: 'Сбросить питч A' }).click()
  // Real Chromium multi-touch dispatch: separate pointer captures for A/B,
  // plus the native range control receives a third finger concurrently.
  await page.setViewportSize({ width: 320, height: 1100 })
  await page.locator('[data-cue="A"]').click(); await page.locator('[data-cue="B"]').click()
  const touch = await page.context().newCDPSession(page)
  const a = await page.locator('[data-wheel="A"]').boundingBox(), b = await page.locator('[data-wheel="B"]').boundingBox()
  const fader = await page.locator('[data-crossfader]').boundingBox()
  const point = (bounds, angle, id) => ({ id, x: bounds.x + bounds.width / 2 + Math.cos(angle) * bounds.width * .31, y: bounds.y + bounds.height / 2 + Math.sin(angle) * bounds.height * .31, radiusX: 3, radiusY: 3, force: 1 })
  const faderPoint = { id: 3, x: fader.x + fader.width / 2, y: fader.y + fader.height / 2, radiusX: 3, radiusY: 3, force: 1 }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(a, 0, 1), point(b, 0, 2), faderPoint] })
  await waitStatus('A', 'scratching'); await waitStatus('B', 'scratching')
  const aBefore = await number(deck('A'), 'unwrapped'), bBefore = await number(deck('B'), 'unwrapped')
  for (let i = 1; i <= 16; i++) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(a, -i / 16 * Math.PI, 1), point(b, i / 16 * Math.PI, 2), { ...faderPoint, x: fader.x + fader.width * (.5 + i / 16 * .4) }] })
    await page.waitForTimeout(24)
  }
  const multiTouch = { aBefore, aAfter: await number(deck('A'), 'unwrapped'), bBefore, bAfter: await number(deck('B'), 'unwrapped'), crossfader: Number(await page.locator('[data-crossfader]').inputValue()) }
  ok('A, B and crossfader accept three simultaneous touches', multiTouch.aAfter < aBefore - .6 && multiTouch.bAfter > bBefore + .6 && multiTouch.crossfader > .8, JSON.stringify(multiTouch))
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.detach(); await waitStatus('A', 'paused'); await waitStatus('B', 'paused')
  await setRange('[data-crossfader]', .5)
  await page.locator('[data-cue="A"]').click(); await page.locator('[data-cue="B"]').click()
  await page.locator('[data-upload="A"]').setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('invalid audio') })
  await page.getByRole('alert').waitFor()
  ok('Invalid upload reports an error without losing loaded audio', (await page.locator('[data-track-name="A"]').textContent()) === 'Dust break')
  // A normal action clears the recoverable upload error.
  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'playing')
  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'paused')
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width >= 901 ? 900 : 1000 })
    await page.waitForTimeout(80)
    const geometry = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('[data-wheel], button, [data-pitch], [data-tone], [data-crossfader]')]
      return { scrollWidth: document.documentElement.scrollWidth, width: innerWidth, controls: nodes.map(node => { const r = node.getBoundingClientRect(); return { name: node.getAttribute('aria-label') ?? node.getAttribute('data-wheel') ?? node.textContent, x: r.x, right: r.right, height: r.height, width: r.width } }) }
    })
    ok(`No clipping at ${width}px`, geometry.scrollWidth === width && geometry.controls.every(control => control.x >= 0 && control.right <= width + .1), JSON.stringify(geometry))
    ok(`44px control targets at ${width}px`, geometry.controls.every(control => control.height >= 44 && control.width >= 44))
    if (width >= 901) ok('Desktop mixer is completely visible in first 900px', await page.locator('.mixer').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight))
    await page.mouse.move(0, 0)
    await page.screenshot({ path: resolve(screenshots, `${width}.png`), fullPage: true })
    report.viewports.push({ width, screenshot: `.qa/screenshots/${width}.png`, geometry })
  }
  await page.locator('[data-play="A"]').click(); await waitStatus('A', 'playing')
  await page.locator('[data-play="A"]').hover()
  await page.screenshot({ path: resolve(screenshots, '1440-playing-hover.png'), fullPage: true })
  const hoverContrast = await page.locator('[data-play="A"]').evaluate(element => {
    const style = getComputedStyle(element)
    const luminance = color => {
      const parts = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { const unit = value / 255; return unit <= .04045 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4 })
      return .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2]
    }
    const fg = luminance(style.color), bg = luminance(style.backgroundColor)
    return { color: style.color, background: style.backgroundColor, ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) }
  })
  ok('Selected play hover preserves text contrast', hoverContrast.ratio >= 4.5, JSON.stringify(hoverContrast))
  ok('No runtime errors', issues.length === 0, issues.join('\n'))
  await writeFile(resolve(qa, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await writeFile(resolve(qa, `report-${report.production ? 'production' : 'dev'}.json`), JSON.stringify(report, null, 2) + '\n')
  if (process.argv.includes('--appearance')) {
    process.env.PORTFOLIO_TEST_URL = testURL
    await import('./appearance.mjs')
  }
  if (process.argv.includes('--taste')) {
    const inspected = await new Promise((done, reject) => {
      const child = spawn(process.execPath, ['C:/Users/quququw/.agents/skills/design-taste-frontend/scripts/inspect.mjs', '--app', testURL, '--widths', '1440,768,390,320', '--out', resolve(qa, 'taste/inspect')], { cwd: app, timeout: 90000 })
      let stdout = '', stderr = ''
      child.stdout.on('data', chunk => { stdout += chunk }); child.stderr.on('data', chunk => { stderr += chunk })
      child.on('error', reject); child.on('exit', status => done({ stdout, stderr, status }))
    })
    console.log(inspected.stdout)
    if (inspected.stderr) console.error(inspected.stderr)
    await writeFile(resolve(qa, 'taste-inspection.txt'), inspected.stdout + inspected.stderr)
    assert.equal(inspected.status, 0, 'Taste inspection failed; see .qa/taste-inspection.txt')
  }
  console.log(JSON.stringify({ result: 'PASS', checks: report.assertions.length, audio: report.audio, screenshots }, null, 2))
} finally {
  await browser.close()
  if (server) await new Promise(resolveClose => server.httpServer.close(resolveClose))
}

function titlesForQA(letter) { return letter === 'A' ? 'Dust break' : 'Night signal' }
