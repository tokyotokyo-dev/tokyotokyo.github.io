import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { galleryProjects, variantUrl } from '../mini-apps/variants.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('playwright')
const sharp = require('sharp')
const origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4180'
const args = process.argv.slice(2)
const option = name => args.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3)
const proof = args.includes('--proof')
const experiencesOnly = proof || args.includes('--experiences-only')
const only = option('app')?.split(',')
const locales = option('locale')?.split(',') ?? ['ru', 'en']
const appearances = option('appearance')?.split(',') ?? ['light', 'dark']
for (const arg of args) if (!/^--(app|locale|appearance)=.+$/.test(arg) && !['--proof', '--experiences-only'].includes(arg)) throw new Error(`Unknown option: ${arg}`)
for (const id of only ?? []) if (!galleryProjects.some(app => app.id === id)) throw new Error(`Unknown app: ${id}`)
if (locales.some(locale => !['ru', 'en'].includes(locale)) || appearances.some(appearance => !['light', 'dark'].includes(appearance))) throw new Error('Use --locale=ru,en and --appearance=light,dark')
const projects = galleryProjects.filter(app => (!only || only.includes(app.id)) && (!experiencesOnly || app.kind === 'experience'))
if (!projects.length) throw new Error('No projects selected')
const evidenceDirectory = resolve(root, 'artifacts/ai-slop-fixes/previews')
const outputDirectory = proof ? resolve(evidenceDirectory, 'candidates') : resolve(root, 'public/previews')
const outputSize = { width: 960, height: 720 }

// Capture a complete, real app layout. These widths select useful native layouts;
// the final resize contains the entire element and never trims a canvas edge.
const framing = {
  core: { width: 1440, height: 960, element: '.core-shell', required: ['.core-mechanism', '.core-readout', '.core-upgrades', '.core-restart'] },
  sand: { width: 1120, height: 840, element: '.sand-app', required: ['.sand-canvas', '.sand-tools', '.sand-footer'] },
  lofi: { width: 1440, height: 1000, element: '.lofi-app', required: ['.transport', '.sequencer', '.lower-controls', '.output-controls'] },
  glitch: { width: 1120, height: 840, element: '.glitch-app', required: ['.preview-stage', '.inspector-toolbar', '.export-section'] },
  aquarium: { width: 1120, height: 840, element: '.aquarium-app', required: ['.aquarium-tank canvas', '.aquarium-viewbar', '.aquarium-controls'] },
  turntable: { width: 1184, height: 900, element: '.turntable-app', required: ['.deck-a', '.deck-b', '.crossfader-section', '.help'] },
  pixels: { width: 1120, height: 840, element: '.pixel-app', required: ['.artboard', '.tools', '.tool-rail', '.canvas-controls', '.keyboard-help'] },
  drive: { width: 1280, height: 840, element: '.night-drive', required: ['.arena', '.instruments', '.arena-bottom', '.steering-wheel', '.pedals', '.track-status'] },
  lock: { width: 1120, height: 840, element: '.lock-app', required: ['.mechanism', '.angle-control', '.torque-control', '.game-footer'] },
  maze: { width: 1120, height: 840, element: '.maze-app', required: ['.maze-field canvas', '.movement', '.mark-controls'] },
  terrarium: { width: 1120, height: 840, element: '.terrarium-app', required: ['.terrarium-stage canvas', '.terrarium-toolbar', '.terrarium-status'] },
  engine: { width: 1440, height: 1000, element: '.engine-app', required: ['.engine-canvas-wrap canvas', '.engine-instruments', '.engine-controls'] },
}

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
}

async function ready(page, app) {
  await page.locator('h1').waitFor()
  if (app.id === 'store') await page.frameLocator('iframe').locator('.admin-state').waitFor()
  if (app.id === 'glitch') await page.locator('.preview-stage[aria-busy="false"]').waitFor()
  if (app.id === 'aquarium' || app.id === 'terrarium') {
    await page.locator('canvas[data-models]').waitFor()
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas[data-models]')
      return Boolean(canvas?.dataset.models) && Number(canvas?.dataset.triangles) > 0 && Number(canvas?.dataset.renderCalls) > 0
    })
    await page.locator(app.id === 'aquarium' ? '.aquarium-tank[aria-busy="false"]' : '.terrarium-stage[aria-busy="false"]').waitFor()
  }
  await settle(page)
}

async function prepareState(page, id) {
  if (id === 'core') {
    const attack = page.locator('.core-hit')
    const laser = page.locator('[data-upgrade="laser"] > button')
    const initialHp = Number(await page.locator('.core-app').getAttribute('data-hp'))
    let taps = 0
    while (await laser.isDisabled()) {
      if (++taps > 160) throw new Error('Core: laser did not become affordable through real hits')
      await attack.click()
    }
    await laser.click()
    await page.waitForFunction(() => Number(document.querySelector('.core-app')?.dataset.laser) >= 1)
    while (Number(await page.locator('.core-app').getAttribute('data-layer')) === 0 && Number(await page.locator('.core-app').getAttribute('data-hp')) > initialHp * .45) {
      if (++taps > 160) throw new Error('Core: hits did not damage the armor')
      await attack.click()
    }
    // Let the transient damage numbers expire while retaining real damaged armor.
    await page.waitForFunction(() => !document.querySelector('.core-damage'))
  }
  if (id === 'sand') {
    await page.waitForFunction(() => Number(document.querySelector('.sand-field-meta strong')?.textContent.replace(/\D/g, '')) > 0)
    await page.locator('[data-action="pause"]').click()
  }
  if (id === 'lofi') {
    await page.locator('[data-testid="play"]').click()
    await page.waitForFunction(() => document.querySelector('.lofi-app')?.dataset.status === 'playing' && Number(document.querySelector('.lofi-app')?.dataset.currentStep) >= 0)
  }
  if (id === 'aquarium') {
    await page.locator('.aquarium-feed').click()
    await page.locator('.aquarium-feed-center').click()
    await page.waitForFunction(() => Number(document.querySelector('.aquarium-app')?.dataset.fed) > 0)
  }
  if (id === 'turntable') {
    await page.locator('[data-play="A"]').click()
    await page.waitForFunction(() => document.querySelector('[data-deck="A"]')?.dataset.status === 'playing')
  }
  if (id === 'maze') {
    await page.locator('.scene-prompt button').click()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Space')
    await page.waitForFunction(() => Number(document.querySelector('.maze-app')?.dataset.marks) > 0)
  }
  if (id === 'terrarium') {
    await page.locator('.terrarium-actions button').first().click()
    await page.waitForFunction(() => Number(document.querySelector('.terrarium-app')?.dataset.fed) > 0)
  }
  if (id === 'drive') {
    await page.keyboard.down('ArrowUp')
    await page.waitForFunction(() => Number(document.querySelector('.night-drive')?.dataset.speed) > 5 && Number(document.querySelector('.night-drive')?.dataset.elapsed) > .3)
  }
  if (id === 'engine') {
    await page.locator('.engine-start').click()
    await page.waitForFunction(() => document.querySelector('.engine-app')?.dataset.mode === 'running')
    await page.keyboard.down('w')
    await page.waitForFunction(() => Number(document.querySelector('.tach-reading b')?.textContent.replace(/\D/g, '')) > 2500)
    await page.keyboard.up('w')
  }
  if (id === 'lock') {
    const angle = page.locator('[data-angle-input]')
    await angle.focus()
    for (let step = 0; step < 56; step++) await angle.press('ArrowLeft')
  }
  await page.mouse.move(1, 1)
  await settle(page)
}

async function inspectFraming(page, policy) {
  return page.evaluate(({ element, required }) => {
    const target = document.querySelector(element)
    const rect = node => { const box = node.getBoundingClientRect(); return { x: box.x + scrollX, y: box.y + scrollY, width: box.width, height: box.height } }
    const bounds = rect(target)
    const contains = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1
    const parts = required.map(selector => {
      const node = target.querySelector(selector)
      if (!node || !node.checkVisibility()) throw new Error(`Required preview content is not visible: ${selector}`)
      const box = rect(node)
      if (!box.width || !box.height || !contains(bounds, box)) throw new Error(`Required preview content falls outside ${element}: ${selector}`)
      for (let ancestor = node.parentElement; ancestor && ancestor !== target; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor), clipX = /hidden|clip|auto|scroll/.test(style.overflowX), clipY = /hidden|clip|auto|scroll/.test(style.overflowY), clip = rect(ancestor)
        if ((clipX && (box.x < clip.x - 1 || box.x + box.width > clip.x + clip.width + 1)) || (clipY && (box.y < clip.y - 1 || box.y + box.height > clip.y + clip.height + 1))) throw new Error(`Required preview content is clipped by an ancestor: ${selector}`)
      }
      return { selector, box }
    })
    let background = getComputedStyle(target).backgroundColor
    for (let ancestor = target.parentElement; background === 'rgba(0, 0, 0, 0)' && ancestor; ancestor = ancestor.parentElement) background = getComputedStyle(ancestor).backgroundColor
    if (background === 'rgba(0, 0, 0, 0)') throw new Error('No opaque surface found for preview letterbox')
    const app = document.querySelector('#root > *')
    return { bounds, parts, background, appState: { ...app?.dataset }, canvases: [...target.querySelectorAll('canvas')].filter(canvas => canvas.checkVisibility() && canvas.getBoundingClientRect().width > 0).map(canvas => ({ width: canvas.width, height: canvas.height, state: { ...canvas.dataset } })) }
  }, policy)
}

const records = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const locale of locales) for (const appearance of appearances) {
    const directory = resolve(outputDirectory, locale, appearance)
    await mkdir(directory, { recursive: true })
    for (const app of projects) {
      if (app.id === 'store' && appearance === 'light') continue
      const policy = app.id === 'store' ? outputSize : framing[app.id]
      if (!policy) throw new Error(`Missing framing policy: ${app.id}`)
      const context = await browser.newContext({ viewport: { width: policy.width, height: policy.height }, colorScheme: appearance, reducedMotion: 'reduce' })
      await context.addInitScript(({ locale, appearance }) => { localStorage.setItem('portfolio:locale', locale); localStorage.setItem('portfolio:appearance', appearance) }, { locale, appearance })
      await context.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }))
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      try {
        await page.goto(`${origin}${variantUrl(app)}${app.id === 'maze' ? '&preview=1' : ''}`, { waitUntil: 'networkidle' })
        await ready(page, app)
        const target = app.id === 'store' ? resolve(outputDirectory, `${locale}/store.webp`) : resolve(directory, `${app.id}.webp`)
        if (app.id === 'store') {
          await page.screenshot({ path: target, type: 'webp' })
        } else {
          await prepareState(page, app.id)
          // Hold the actual tension control through capture; no simulated game data.
          if (app.id === 'lock') {
            const box = await page.locator('[data-torque]').boundingBox()
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
            await page.mouse.down()
            await page.waitForFunction(() => Number(document.querySelector('.lock-app')?.dataset.turn) >= .2 && document.querySelector('.lock-app')?.dataset.held === 'true')
          }
          const composition = await inspectFraming(page, policy)
          const source = await page.locator(policy.element).screenshot({ type: 'png' })
          const capturedState = await page.locator('#root > *').evaluate(element => ({ ...element.dataset }))
          if (app.id === 'lock' && (capturedState.held !== 'true' || capturedState.stage !== 'playing' || Number(capturedState.turn) <= 0)) throw new Error('Lock: tension state ended before the screenshot completed')
          if (app.id === 'drive' && (capturedState.state !== 'running' || Number(capturedState.speed) <= 5 || Number(capturedState.elapsed) <= .3)) throw new Error('Drive: screenshot did not capture real, moving gameplay')
          const sourceSize = await sharp(source).metadata()
          const scale = Math.min(outputSize.width / sourceSize.width, outputSize.height / sourceSize.height)
          const encoded = await sharp(source).resize({ ...outputSize, fit: 'contain', background: composition.background }).webp({ quality: 90 }).toFile(target)
          if (encoded.width !== outputSize.width || encoded.height !== outputSize.height) throw new Error(`${app.id}: output must remain ${outputSize.width} × ${outputSize.height}`)
          if (proof) await writeFile(resolve(directory, `${app.id}.source.png`), source)
          if (app.id === 'lock') await page.mouse.up()
          if (app.id === 'drive') await page.keyboard.up('ArrowUp')
          records.push({ app: app.id, locale, appearance, capturedAt: new Date().toISOString(), url: page.url(), viewport: { width: policy.width, height: policy.height }, element: policy.element, source: { width: sourceSize.width, height: sourceSize.height, sha256: createHash('sha256').update(source).digest('hex') }, output: { ...outputSize, fit: 'contain', scale, contentWidth: Math.round(sourceSize.width * scale), contentHeight: Math.round(sourceSize.height * scale), path: target }, ...composition, capturedState, errors })
          if (errors.length) throw new Error(`${app.id}: page errors: ${errors.join('; ')}`)
        }
        console.log(`Captured ${app.id} ${locale}/${appearance}${proof ? ' (proof; public previews untouched)' : ''}`)
      } finally { await context.close() }
    }
  }
} finally {
  await browser.close()
  if (records.length) {
    await mkdir(evidenceDirectory, { recursive: true })
    const manifest = resolve(evidenceDirectory, proof ? 'proof-manifest.json' : 'capture-manifest.json')
    let previous = []
    if (proof) {
      try { previous = JSON.parse(await readFile(manifest, 'utf8')).records ?? [] } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    const unique = new Map([...previous, ...records].map(record => [`${record.app}/${record.locale}/${record.appearance}`, record]))
    const merged = [...unique.values()].sort((a, b) => a.app.localeCompare(b.app) || a.locale.localeCompare(b.locale) || a.appearance.localeCompare(b.appearance))
    await writeFile(manifest, JSON.stringify({ origin, proof, records: merged }, null, 2) + '\n')
  }
}
