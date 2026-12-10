import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url)), app = resolve(here, '..'), root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('@playwright/test')
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const artifacts = resolve(here, 'artifacts')
await mkdir(artifacts, { recursive: true })
const typecheck = spawnSync(process.execPath, [requireBase.resolve('typescript/bin/tsc'), '-p', resolve(here, 'tsconfig.json')], { cwd: app, encoding: 'utf8' })
assert.equal(typecheck.status, 0, typecheck.stdout + typecheck.stderr)

// This app-only build writes exclusively inside 13-lofi; the gallery build belongs to main.
const config = {
  configFile: false, root: app, base: './', publicDir: false, envFile: false,
  plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') })), dedupe: ['react', 'react-dom'] },
  build: { outDir: resolve(here, 'dist'), emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 5293, strictPort: true },
}
const isolated = process.argv.includes('--isolated')
let server
if (isolated) { await build(config); server = await preview(config) }
const requestedUrl = new URL(process.env.PORTFOLIO_TEST_URL ?? 'http://127.0.0.1:5180/mini-apps/13-lofi/')
if (requestedUrl.pathname === '/') requestedUrl.pathname = '/mini-apps/13-lofi/'
const url = isolated ? 'http://127.0.0.1:5293/' : requestedUrl.href
const executablePath = process.env.LOFI_CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(path => existsSync(path))
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
const errors = [], results = []
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } })
  await context.route('https://telegram.org/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // Capture real browser AudioContext instances without changing their audio behavior.
   await page.addInitScript(() => {
    localStorage.setItem('portfolio:locale', 'ru')
    localStorage.setItem('portfolio:appearance', 'light')
    window.__audioContexts = []
    const NativeContext = window.AudioContext
    window.AudioContext = class extends NativeContext {
      constructor(...args) { super(...args); this.__gains = []; window.__audioContexts.push(this) }
      createGain() { const gain = super.createGain(); this.__gains.push(gain); return gain }
    }
  })
  await page.goto(url)
  await page.getByRole('heading', { name: 'Lo-fi лаборатория' }).waitFor()
  assert.equal(await page.locator('.step').count(), 96)
  assert.equal(await page.evaluate(() => window.__audioContexts.length), 0, 'No audio context before user playback')
  assert.equal(await page.locator('[data-stepcount]').getAttribute('data-stepcount'), '16')
  assert.equal(await page.locator('.track-detail, .track-mix').count(), 0, 'Rows omit synthesis recipes and duplicate mix status')
  assert.equal(await page.locator('.mixer-track').count(), 6, 'One mixer row per instrument')
  assert.equal(await page.locator('.track-volume input').count(), 6, 'One volume control per instrument')
  for (const track of ['kick', 'snare', 'hat', 'perc', 'bass', 'keys']) {
    assert.equal(await page.getByTestId(`mute-${track}`).count(), 1)
    assert.equal(await page.getByTestId(`solo-${track}`).count(), 1)
    assert.equal(await page.locator(`[data-mixer-track="${track}"] .track-volume > span`).textContent(), await page.locator(`[data-track="${track}"] .track-title`).textContent(), 'Mixer and grid use the same track name')
  }
  const initialDesktopLayout = await page.evaluate(() => {
    const play = document.querySelector('.play-button').getBoundingClientRect()
    const swing = document.querySelector('.transport > .swing-control').getBoundingClientRect()
    const step = document.querySelector('.step:not([hidden])').getBoundingClientRect()
    return { playY: play.y, swingY: swing.y, stepWidth: step.width, bankSize: document.querySelector('.tracks').dataset.bankSize }
  })
  assert.ok(Math.abs(initialDesktopLayout.playY - initialDesktopLayout.swingY) < 20, 'Desktop swing stays in the shared transport row')
  assert.ok(initialDesktopLayout.stepWidth >= 44, 'Desktop pads retain a usable width')
  assert.equal(initialDesktopLayout.bankSize, '16')
  results.push('Desktop transport keeps play, tempo and swing on one row; one named mixer provides all six volume/mute/solo controls, with no recipe or duplicate mix rail')
  const responsiveBoundaries = []
  for (const width of [320, 390, 599, 600, 679, 680, 1099, 1100, 1199, 1200, 1440]) {
    const expectedBank = width < 600 ? 4 : width < 1100 ? 8 : 16
    await page.setViewportSize({ width, height: 900 })
    await page.waitForFunction(size => document.querySelector('.tracks')?.dataset.bankSize === String(size), expectedBank)
    const layout = await page.evaluate(() => {
      const pads = [...document.querySelectorAll('.step:not([hidden])')].map(pad => pad.getBoundingClientRect())
      const fontSize = selector => Number.parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)
      return {
        documentWidth: document.documentElement.scrollWidth,
        visiblePads: pads.length,
        smallestPad: Math.min(...pads.map(pad => pad.width)),
        rightmostPad: Math.max(...pads.map(pad => pad.right)),
        trackHeight: document.querySelector('.tracks').getBoundingClientRect().height,
        typography: {
          stepRuler: fontSize('.step-ruler'), beatRuler: fontSize('.beat-ruler'),
          trackTitle: fontSize('.track-title'), trackCount: fontSize('.track-count'),
          mixerLabel: fontSize('.track-volume > span'), mixerValue: fontSize('.track-volume output'),
        },
      }
    })
    assert.equal(layout.documentWidth, width, `No overflow at responsive boundary ${width}`)
    assert.equal(layout.visiblePads, expectedBank * 6, `Six rows expose the expected bank at ${width}`)
    assert.ok(layout.smallestPad >= 44, `Pads remain at least 44px wide at ${width}`)
    assert.ok(layout.rightmostPad <= width, `Last pad remains on-screen at ${width}`)
    assert.ok(layout.trackHeight <= 310, `Six tracks stay compact at ${width}`)
    for (const [label, size] of Object.entries(layout.typography)) {
      assert.ok(size >= 12, `${label} remains at least 12px at ${width}; got ${size}`)
    }
    responsiveBoundaries.push({ width, bankSize: expectedBank, ...layout })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.waitForFunction(() => document.querySelector('.tracks')?.dataset.bankSize === '16')
  results.push('Responsive transition boundaries preserve six aligned rows, visible 44px pads and fit at 320/390/599/600/679/680/1099/1100/1199/1200/1440px')
  const target = page.getByTestId('step-kick-2')
  assert.equal(await target.getAttribute('aria-pressed'), 'false')
  await target.click(); assert.equal(await target.getAttribute('aria-pressed'), 'true')
  await page.reload(); assert.equal(await target.getAttribute('aria-pressed'), 'true')
  results.push('96 accessible pads; toggle persists across reload; no automatic sound')

  await page.setViewportSize({ width: 320, height: 900 })
  await page.locator('[data-bank-size="4"]').waitFor()
  assert.equal(await page.locator('.step:visible').count(), 24)
  for (let bank = 0; bank < 4; bank++) {
    await page.getByTestId(`bank-${bank}`).click()
    for (const track of ['kick', 'snare', 'hat', 'perc', 'bass', 'keys']) {
      assert.equal(await page.locator(`[data-track="${track}"] .step:visible`).count(), 4)
      await page.getByTestId(`step-${track}-${bank * 4 + 1}`).click()
      await page.getByTestId(`step-${track}-${bank * 4 + 1}`).click()
    }
  }
  await page.getByTestId('bank-0').click()
  await page.getByTestId('step-kick-4').focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.getByTestId('bank-1').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'step-kick-5')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'step-snare-5')
  await page.keyboard.press('End')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'step-snare-16')
  await page.keyboard.press('Home')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'step-snare-1')
  await page.getByTestId('bank-3').click()
  await page.setViewportSize({ width: 320, height: 740 })
  assert.equal(await page.getByTestId('bank-3').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByTestId('step-kick-13').isVisible(), true)
  assert.equal(await page.getByTestId('step-kick-1').isVisible(), false)
  await page.setViewportSize({ width: 768, height: 1000 })
  await page.locator('[data-bank-size="8"]').waitFor()
  assert.equal(await page.getByTestId('bank-1').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByTestId('step-kick-13').isVisible(), true)
  results.push('320px: four banks expose all 96 pads as six aligned rows; arrow keys cross banks and tracks; Home/End reach steps 1/16')
  results.push('Height-only resize preserves the selected bank; column-count changes retain its step range')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.locator('[data-bank-size="16"]').waitFor()

  await page.getByTestId('play').click()
  await page.locator('[data-status="playing"]').waitFor()
  await page.waitForFunction(() => Number(document.querySelector('[data-current-step]').dataset.currentStep) >= 1)
  assert.ok(await page.evaluate(() => document.querySelector('progress').value > 0))
  assert.equal(await page.evaluate(() => window.__audioContexts.at(-1).state), 'running')
  const liveTrackLevels = []
  for (const [index, track] of ['kick', 'snare', 'hat', 'perc', 'bass', 'keys'].entries()) {
    const slider = page.locator(`[data-mixer-track="${track}"] input`)
    const savedLevel = await slider.inputValue()
    await slider.fill('31')
    await page.waitForFunction(index => Math.abs(window.__audioContexts.at(-1).__gains[index + 1].gain.value - .31) < .001, index)
    await page.getByTestId(`mute-${track}`).click()
    await page.waitForFunction(index => window.__audioContexts.at(-1).__gains[index + 1].gain.value < .001, index)
    await page.getByTestId(`mute-${track}`).click()
    await page.waitForFunction(index => Math.abs(window.__audioContexts.at(-1).__gains[index + 1].gain.value - .31) < .001, index)
    await page.getByTestId(`solo-${track}`).click()
    await page.waitForFunction(index => window.__audioContexts.at(-1).__gains.slice(1, 7).every((node, other) => other === index ? node.gain.value > .3 : node.gain.value < .001), index)
    liveTrackLevels.push({ track, soloGains: await page.evaluate(() => window.__audioContexts.at(-1).__gains.slice(1, 7).map(node => node.gain.value)) })
    await page.getByTestId(`solo-${track}`).click()
    await slider.fill(savedLevel)
  }
  results.push('All six live instrument GainNodes follow their sole volume control, mute/unmute, and solo isolation during uninterrupted playback')
  await page.screenshot({ path: resolve(artifacts, 'lofi-playing.png'), fullPage: true })
  await page.getByTestId('play').click()
  await page.locator('[data-status="paused"]').waitFor()
  await page.waitForFunction(() => window.__audioContexts.at(-1).state === 'closed')
  assert.equal(await page.locator('[data-current-step]').getAttribute('data-current-step'), '-1')
  await page.getByTestId('play').click(); await page.locator('[data-status="playing"]').waitFor()
  await page.getByTestId('play').click(); await page.locator('[data-status="paused"]').waitFor()
  results.push('Real AudioContext starts, advances steps/progress, closes on pause and restart')

  const prior = await page.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1'))
  await page.getByTestId('generate').click()
  const generated = await page.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1'))
  assert.notEqual(generated, prior)
  const parsed = JSON.parse(generated)
  assert.equal(Object.keys(parsed.steps).length, 6)
  for (const steps of Object.values(parsed.steps)) assert.equal(steps.length, 16)
  results.push('Generation creates a new editable six-track pattern')

  if (!(await page.locator('.mixer').getAttribute('open') !== null)) await page.locator('.mixer summary').click()
  await page.getByTestId('mute-kick').click()
  await page.getByTestId('solo-snare').click()
  assert.equal(await page.getByTestId('mute-kick').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByTestId('solo-snare').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.track.is-muted').count(), 0, 'Mix state stays with its controls, keeping grid names readable')
  assert.equal(await page.locator('[data-mixer-track="kick"] input').inputValue(), '80', 'Mute preserves the editable saved level')
  await page.getByTestId('play').click(); await page.locator('[data-status="playing"]').waitFor()
  const soloGains = await page.evaluate(() => window.__audioContexts.at(-1).__gains.slice(1, 7).map(node => node.gain.value))
  assert.equal(soloGains[0], 0)
  assert.ok(soloGains[1] > 0)
  assert.deepEqual(soloGains.slice(2), [0, 0, 0, 0])
  await page.getByTestId('mute-snare').click()
  await page.waitForFunction(() => window.__audioContexts.at(-1).__gains[2].gain.value < .001)
  await page.getByTestId('mute-snare').click()
  await page.waitForFunction(() => window.__audioContexts.at(-1).__gains[2].gain.value > .5)
  await page.getByTestId('play').click()
  results.push('Real live GainNodes respect solo isolation, immediate mute and unmute while playback continues')

  await page.getByRole('slider', { name: 'Свинг', exact: true }).fill('39')
  await page.getByRole('slider', { name: 'Темп', exact: true }).fill('91')
  await page.getByRole('slider', { name: 'Громкость дождя', exact: true }).fill('37')
  await page.getByRole('slider', { name: 'Громкость Бочка', exact: true }).fill('63')
  assert.equal(await page.locator('[data-mixer-track="kick"] output').textContent(), '63%')
  await page.getByRole('combobox', { name: 'Последовательность аккордов' }).selectOption('night')
  await page.getByTestId('share').click()
  const sharedUrl = await page.getByTestId('share-link').inputValue()
  assert.match(sharedUrl, /#lofi=/)
  const sharedState = await page.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1'))
  const fresh = await context.newPage()
  await fresh.goto('about:blank')
  await page.evaluate(() => localStorage.removeItem('portfolio:lofi-lab:v1'))
  await fresh.goto(sharedUrl)
  assert.equal(await fresh.getByRole('slider', { name: 'Свинг', exact: true }).inputValue(), '39')
  assert.equal(await fresh.getByRole('slider', { name: 'Темп', exact: true }).inputValue(), '91')
  assert.equal(await fresh.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1')), sharedState)
  assert.equal(await fresh.getByTestId('mute-kick').getAttribute('aria-pressed'), 'true')
  assert.equal(await fresh.getByTestId('solo-snare').getAttribute('aria-pressed'), 'true')
  await fresh.reload()
  assert.equal(await fresh.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1')), sharedState)
  results.push('Share URL restores all steps, tempo, swing, track mix, harmony and noise, including reload')
  results.push('Mute and solo states persist through share/reload in their sole mixer controls')
  await fresh.close()
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('permission denied') } } }) })
  await page.getByTestId('share').click()
  assert.match(await page.getByTestId('notice').textContent(), /скопируйте/)
   assert.equal(await page.getByTestId('share-link').inputValue(), sharedUrl)
   await page.locator('.share-result button').click()
   assert.match(await page.getByTestId('notice').textContent(), /скопируйте/)
  results.push('Clipboard denial keeps the full visible URL available for manual copying')

  const downloadPromise = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const download = await downloadPromise
  const wavFile = resolve(artifacts, 'lofi-export.wav')
  await download.saveAs(wavFile)
  const wav = await readFile(wavFile)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF'); assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wav.readUInt16LE(20), 1); assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt32LE(24), 44100); assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(4) + 8, wav.length)
  assert.equal(wav.readUInt32LE(40) + 44, wav.length)
  const expectedFrames = Math.ceil((240 / 91 * 2 + 1.35) * 44100)
  assert.equal((wav.length - 44) / 4, expectedFrames)
  let peak = 0, energy = 0
  for (let i = 44; i < wav.length; i += 2) { const value = Math.abs(wav.readInt16LE(i)); peak = Math.max(peak, value); energy += value }
  assert.ok(peak > 500 && energy / ((wav.length - 44) / 2) > 20, 'Export contains actual audio')
   const secondDownloadPromise = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const secondDownload = await secondDownloadPromise
  const secondPath = resolve(artifacts, 'lofi-repeat.wav')
  await secondDownload.saveAs(secondPath)
  const repeatedWav = await readFile(secondPath)
  assert.equal(repeatedWav.length, wav.length)
  let maximumDifference = 0
  for (let i = 44; i < wav.length; i += 2) maximumDifference = Math.max(maximumDifference, Math.abs(wav.readInt16LE(i) - repeatedWav.readInt16LE(i)))
  assert.ok(maximumDifference <= 2, `Same seeded audio on repeat render; max PCM rounding difference ${maximumDifference}`)
   results.push(`Actual seeded stereo PCM WAV: ${wav.length} bytes, 44100 Hz, correct duration and nonzero samples; repeat difference at most ${maximumDifference} PCM units`)

   await page.getByTestId('mute-kick').click()
   await page.getByTestId('solo-snare').click()
   for (const track of ['Бочка', 'Хэты', 'Перкуссия', 'Бас', 'Клавиши']) await page.getByRole('slider', { name: `Громкость ${track}`, exact: true }).fill('0')
   const soloDownloadPromise = page.waitForEvent('download')
   await page.getByTestId('export').click()
   const soloDownload = await soloDownloadPromise
   const soloPath = resolve(artifacts, 'lofi-solo-equivalent.wav')
   await soloDownload.saveAs(soloPath)
   const soloWav = await readFile(soloPath)
   let soloDifference = 0
   for (let i = 44; i < wav.length; i += 2) soloDifference = Math.max(soloDifference, Math.abs(wav.readInt16LE(i) - soloWav.readInt16LE(i)))
   assert.ok(soloDifference <= 2)
   results.push(`Solo export matches an equivalent mix with all other track levels at zero; max PCM difference ${soloDifference}`)

   for (const track of ['kick', 'snare', 'hat', 'perc', 'bass', 'keys']) {
     if (await page.getByTestId(`mute-${track}`).getAttribute('aria-pressed') !== 'true') await page.getByTestId(`mute-${track}`).click()
   }
   await page.getByRole('slider', { name: 'Громкость дождя', exact: true }).fill('0')
   await page.getByRole('slider', { name: 'Громкость винилового шума', exact: true }).fill('0')
   const muteDownloadPromise = page.waitForEvent('download')
   await page.getByTestId('export').click()
   const muteDownload = await muteDownloadPromise
   const mutePath = resolve(artifacts, 'lofi-mute-buttons.wav')
   await muteDownload.saveAs(mutePath)
   const muteWav = await readFile(mutePath)
   assert.equal(muteWav.subarray(44).every(byte => byte === 0), true)
   results.push('Real M buttons silence the rendered tracks without changing their stored volume values')

   for (const track of ['kick', 'snare', 'hat', 'perc', 'bass', 'keys']) {
     if (await page.getByTestId(`mute-${track}`).getAttribute('aria-pressed') === 'true') await page.getByTestId(`mute-${track}`).click()
     if (await page.getByTestId(`solo-${track}`).getAttribute('aria-pressed') === 'true') await page.getByTestId(`solo-${track}`).click()
   }

  for (const track of ['Бочка', 'Малый', 'Хэты', 'Перкуссия', 'Бас', 'Клавиши']) await page.getByRole('slider', { name: `Громкость ${track}`, exact: true }).fill('0')
  await page.getByRole('slider', { name: 'Громкость дождя', exact: true }).fill('0')
  await page.getByRole('slider', { name: 'Громкость винилового шума', exact: true }).fill('0')
  const silentDownloadPromise = page.waitForEvent('download')
  await page.getByTestId('export').click()
  const silentDownload = await silentDownloadPromise
  const silentPath = resolve(artifacts, 'lofi-muted.wav')
  await silentDownload.saveAs(silentPath)
  const silentWav = await readFile(silentPath)
  let mutedPeak = 0
  for (let i = 44; i < silentWav.length; i += 2) mutedPeak = Math.max(mutedPeak, Math.abs(silentWav.readInt16LE(i)))
  assert.equal(mutedPeak, 0, 'Every track and ambience mix control is respected in export')
  results.push('Muting all six tracks and both noise layers yields a genuinely silent WAV')
  await page.goto(sharedUrl)

  // A real tab visibility transition must close sources and must not resume by itself.
  await page.getByTestId('play').click(); await page.locator('[data-status="playing"]').waitFor()
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.locator('[data-status="paused"]').waitFor()
  await page.waitForFunction(() => window.__audioContexts.at(-1).state === 'closed')
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) })
  assert.equal(await page.locator('[data-status]').getAttribute('data-status'), 'paused')
  results.push('Visibility handler closes audio and requires an explicit restart (synthetic visibility event)')

  await page.goto(`${url}#lofi=not-a-valid-pattern`)
  assert.match(await page.getByTestId('notice').textContent(), /повреждена/)
  assert.equal(await page.locator('.step').count(), 96)
  results.push('Invalid shared payload falls back without crashing')

   await page.getByRole('button', { name: 'Вибрация', exact: true }).click()
   assert.equal(await page.getByRole('button', { name: 'Вибрация', exact: true }).getAttribute('aria-pressed'), 'true')
   await page.getByRole('button', { name: 'Вернуть начальный паттерн' }).click()
   assert.equal(await page.getByRole('slider', { name: 'Темп', exact: true }).inputValue(), '78')
   assert.equal(await page.getByRole('button', { name: 'Вибрация', exact: true }).getAttribute('aria-pressed'), 'false')
   assert.equal(await page.locator('[data-status]').getAttribute('data-status'), 'paused')
   results.push('Haptics toggle updates state; Reset restores initial pattern, mix and haptics and stops playback')

   const keyboardPad = page.getByTestId('step-kick-1')
   await keyboardPad.focus(); await page.keyboard.press('Space')
   assert.equal(await keyboardPad.getAttribute('aria-pressed'), 'false')
   await page.keyboard.press('Enter')
   assert.equal(await keyboardPad.getAttribute('aria-pressed'), 'true')
   await page.getByRole('slider', { name: 'Темп', exact: true }).focus()
   await page.keyboard.press('ArrowRight')
   assert.equal(await page.getByRole('slider', { name: 'Темп', exact: true }).inputValue(), '79')
   await page.getByRole('button', { name: 'Вернуть начальный паттерн' }).click()
   results.push('Space/Enter change pad state; arrow keys change tempo; visible native focus retained')

   const savedBeforeMigration = await page.evaluate(() => JSON.parse(localStorage.getItem('portfolio:lofi-lab:v1')))
   await page.evaluate(pattern => {
     delete pattern.muted; delete pattern.solo
     localStorage.setItem('portfolio:lofi-lab:v1', JSON.stringify(pattern))
     history.replaceState(null, '', location.pathname)
   }, savedBeforeMigration)
   await page.reload()
   assert.equal(await page.getByTestId('mute-kick').getAttribute('aria-pressed'), 'false')
   const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem('portfolio:lofi-lab:v1')))
   assert.deepEqual(migrated.steps, savedBeforeMigration.steps)
   assert.ok(Object.values(migrated.muted).every(value => value === false))
   results.push('Legacy version-1 saves without mute/solo retain all musical data and migrate with both states off')

   await page.evaluate(() => {
     const pattern = JSON.parse(localStorage.getItem('portfolio:lofi-lab:v1'))
     for (const steps of Object.values(pattern.steps)) steps.fill(false)
     localStorage.setItem('portfolio:lofi-lab:v1', JSON.stringify(pattern))
   })
   await page.reload()
   assert.equal(await page.locator('.step.is-active').count(), 0)
   await page.emulateMedia({ reducedMotion: 'reduce' })
   await page.screenshot({ path: resolve(artifacts, 'lofi-empty-reduced-motion.png'), fullPage: true })
   await page.getByTestId('generate').click()
   assert.ok(await page.locator('.step.is-active').count() > 0)
   await page.evaluate(() => { window.OfflineAudioContext = class { constructor() { throw new Error('unavailable') } } })
   await page.getByTestId('export').click()
   assert.match(await page.getByTestId('notice').textContent(), /Не удалось создать WAV/)
   assert.equal(await page.getByTestId('export').isEnabled(), true)
   await page.evaluate(() => { window.AudioContext = class { constructor() { throw new Error('unavailable') } } })
   await page.getByTestId('play').click()
   assert.match(await page.getByTestId('notice').textContent(), /Звук недоступен/)
   await page.screenshot({ path: resolve(artifacts, 'lofi-audio-error.png'), fullPage: true })
   await page.reload()
   results.push('Empty pattern stays editable; generation restores notes; reduced-motion render; forced audio and export failures retain working recovery controls')

   const colors = el => ({ foreground: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor })
   const luminance = color => {
    const components = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 })
    return .2126 * components[0] + .7152 * components[1] + .0722 * components[2]
   }
   const contrast = ({ foreground, background }) => { const a = luminance(foreground), b = luminance(background); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }
   const visualResults = []
   for (const locale of ['ru', 'en']) for (const appearance of ['light', 'dark']) {
     const visual = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
     await visual.route('https://telegram.org/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }))
     await visual.addInitScript(({ locale, appearance }) => {
       localStorage.setItem('portfolio:locale', locale)
       localStorage.setItem('portfolio:appearance', appearance)
     }, { locale, appearance })
     const screen = await visual.newPage()
     screen.on('pageerror', error => errors.push(error.message))
     await screen.goto(url)
      for (const width of [320, 390, 768, 1440]) {
        await screen.setViewportSize({ width, height: width < 500 ? 900 : 1000 })
        await screen.reload()
        await screen.evaluate(() => document.fonts.ready)
       assert.equal(await screen.locator('html').getAttribute('lang'), locale)
       assert.equal(await screen.locator('html').getAttribute('data-appearance'), appearance)
         assert.equal(await screen.locator('.step').count(), 96)
          assert.equal(await screen.locator('.track-detail, .track-mix').count(), 0, `No recipes or duplicate mix status at ${width}`)
       assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `No overflow at ${locale}/${appearance}/${width}`)
        const bounds = await screen.locator('button, .lab-back, summary, select, input[type="range"]').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().height > 0).map(el => { const rect = el.getBoundingClientRect(); return { left: rect.left, right: rect.right, width: rect.width, height: rect.height } }))
       assert.ok(bounds.every(rect => rect.left >= 0 && rect.right <= width + .5 && rect.width >= 44 && rect.height >= 44), `44px controls fit ${locale}/${appearance}/${width}`)
         const clipped = await screen.locator('h1, .slider-control > span, .track-name, .track-title, .track-count, .track-volume > span, .track-volume output, .monitor-copy, button, select').evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent))
       assert.deepEqual(clipped, [], `No clipped labels at ${locale}/${appearance}/${width}`)
     const pairings = await screen.locator('h1, .monitor-copy, .slider-control > span, .slider-control output, .track-name, .track-volume output, button, label[for], select, .save-details').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().height > 0).map(el => {
         const style = getComputedStyle(el)
         let ancestor = el, background = style.backgroundColor
         while (background === 'rgba(0, 0, 0, 0)' && ancestor.parentElement) { ancestor = ancestor.parentElement; background = getComputedStyle(ancestor).backgroundColor }
         return { text: el.textContent.trim(), foreground: style.color, background }
       }))
       const lowestContrast = Math.min(...pairings.map(contrast))
       assert.ok(lowestContrast >= 4.5, `Text contrast ${lowestContrast} at ${locale}/${appearance}/${width}`)
        await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-${width}.png`), fullPage: true })
        const trackBounds = await screen.locator('.tracks').boundingBox()
        assert.ok(trackBounds.height <= 310, `Six tracks stay compact at ${width}`)
        if (width === 320) {
          await screen.getByTestId('bank-3').click()
          await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-bank-13-16.png`), fullPage: true })
          await screen.getByTestId('bank-0').click()
          await screen.locator('.mixer summary').click()
          await screen.getByTestId('mute-kick').click()
          await screen.getByTestId('solo-snare').click()
          await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-mixer-320.png`), fullPage: true })
          await screen.getByTestId('mute-kick').click()
          await screen.getByTestId('solo-snare').click()
          await screen.locator('.mixer summary').click()
        }
       if (locale === 'ru' && appearance === 'light') await screen.screenshot({ path: resolve(artifacts, `lofi-${width}.png`), fullPage: true })
       visualResults.push({ locale, appearance, width, smallestTextContrast: Number(lowestContrast.toFixed(2)) })
     }
     const active = screen.locator('.step[aria-pressed="true"]').first()
     await active.hover(); await screen.waitForTimeout(120)
     const hover = await active.evaluate(colors)
     assert.ok(contrast(hover) >= 4.5)
     await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-selected-hover.png`), fullPage: true })
     const inactive = screen.locator('.step[aria-pressed="false"]').first()
     await inactive.hover(); await screen.waitForTimeout(120)
     const inactiveHover = await inactive.evaluate(colors)
     assert.ok(contrast(inactiveHover) >= 4.5)
     await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-hover.png`), fullPage: true })
     if (locale === 'ru' && appearance === 'light') await screen.screenshot({ path: resolve(artifacts, 'lofi-hover.png'), fullPage: true })
     await active.focus(); await screen.keyboard.press('Tab')
     assert.ok(await screen.evaluate(() => document.activeElement.matches(':focus-visible')))
     await screen.screenshot({ path: resolve(artifacts, `lofi-${locale}-${appearance}-keyboard.png`), fullPage: true })
      results.push(`${locale}/${appearance}: four widths, visible pads at least 44×44px and all six track rows within 310px; selected hover ${contrast(hover).toFixed(2)}:1, inactive hover ${contrast(inactiveHover).toFixed(2)}:1; keyboard focus; phone bank/mixer captures`)
     // Preferences must change the current session without erasing its pattern or stopping playback.
     const beforePreferences = await screen.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1'))
     await screen.getByTestId('play').click(); await screen.locator('[data-status="playing"]').waitFor()
     await screen.locator('.appearance-toggle').click(); await screen.locator('.locale-toggle').click()
     assert.equal(await screen.evaluate(() => localStorage.getItem('portfolio:lofi-lab:v1')), beforePreferences)
     assert.equal(await screen.locator('[data-status]').getAttribute('data-status'), 'playing')
     assert.equal(await screen.locator('html').getAttribute('lang'), locale === 'ru' ? 'en' : 'ru')
     assert.equal(await screen.locator('html').getAttribute('data-appearance'), appearance === 'light' ? 'dark' : 'light')
     await screen.getByTestId('play').click()
     await visual.close()
   }
   results.push('Language/theme switches preserve pattern and active playback in every combination')

   const touch = await browser.newContext({ viewport: { width: 320, height: 900 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  await touch.route('https://telegram.org/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }))
  const touchPage = await touch.newPage(); await touchPage.goto(url)
   await touchPage.getByTestId('bank-3').tap()
   await touchPage.getByTestId('step-hat-16').tap()
  assert.equal(await touchPage.getByTestId('step-hat-16').getAttribute('aria-pressed'), 'true')
  await touchPage.screenshot({ path: resolve(artifacts, 'lofi-touch-320.png'), fullPage: true })
   await touch.close()
   assert.deepEqual(errors, [])
    results.push('Touch input selects bank 13–16 and edits step 16 at 320px; all six tracks are in one compact block')
     await writeFile(resolve(artifacts, 'report.json'), JSON.stringify({ passed: true, url, isolated, results, errors, responsiveBoundaries, visualResults, liveTrackLevels, limitations: ['Chromium browser only, physical Telegram WebView and actual speaker sound not inspected', 'Phones show four of sixteen steps at once, tablets eight; the user changes banks manually while playback continues', 'Visibility transition is dispatched synthetically'] }, null, 2))
  console.log(JSON.stringify({ passed: true, results }, null, 2))
} finally { await browser.close(); if (server) await new Promise(resolve => server.httpServer.close(resolve)) }
