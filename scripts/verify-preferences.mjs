import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { galleryProjects, variantUrl } from '../mini-apps/variants.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('playwright'), sharp = require('sharp')
const origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4180'
const out = resolve(root, 'artifacts/preferences')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = [], failures = [], missing = []
const apps = [{ id: 'gallery', url: '/' }, ...galleryProjects.filter(v => v.kind === 'experience').map(v => ({ ...v, url: variantUrl(v) }))]
const only = process.argv.find(value => value.startsWith('--app='))?.slice(6)
if (only) apps.splice(0, apps.length, ...apps.filter(app => app.id === only))
const quick = process.argv.includes('--inventory')
try {
  for (const app of apps) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', reducedMotion: 'reduce', hasTouch: false })
    await context.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ body: '', contentType: 'application/javascript' }))
    const page = await context.newPage(), errors = [], captures = []
    page.on('pageerror', error => errors.push(error.message))
    try {
      await page.goto(`${origin}${app.url}`, { waitUntil: 'networkidle' })
      await page.locator('h1').waitFor()
      if (app.id === 'glitch') await page.locator('.preview-stage[aria-busy="false"]').waitFor()
      if (app.id === 'aquarium' || app.id === 'terrarium') {
        await page.locator('canvas[data-models]').waitFor()
        await page.waitForFunction(() => Number(document.querySelector('canvas[data-models]')?.dataset.triangles) > 0)
      }
      if (app.id === 'gallery') await page.evaluate(async () => { const images = [...document.images]; for (const image of images) image.loading = 'eager'; await Promise.all(images.map(image => image.decode())) })
      const initialTime = await page.evaluate(() => performance.timeOrigin)
      for (const locale of ['ru', 'en']) {
        if (await page.locator('html').getAttribute('lang') !== locale) await page.locator('.locale-toggle').click()
        await page.waitForFunction(value => document.documentElement.lang === value, locale)
        for (const theme of (quick ? ['light'] : ['light', 'dark'])) {
          if (await page.locator('html').getAttribute('data-appearance') !== theme) await page.locator('.appearance-toggle').click()
          await page.waitForFunction(value => document.documentElement.dataset.appearance === value, theme)
          for (const width of (quick ? [390] : [320, 390, 768, 1440])) {
            await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
            if (app.id === 'gallery') await page.evaluate(async () => { const images = [...document.images]; for (const image of images) image.loading = 'eager'; await Promise.all(images.map(image => image.decode())) })
            await page.evaluate(async () => { scrollTo(0, 0); await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))) })
            const info = await page.evaluate(() => {
              const controls = [...document.querySelectorAll('button, a[href], input, select')]
              const visible = element => { const style = getComputedStyle(element), r = element.getBoundingClientRect(); return r.width > 1 && r.height > 1 && style.visibility !== 'hidden' && style.display !== 'none' && element.checkVisibility() && !element.closest('[hidden], dialog:not([open])') }
              const outside = controls.filter(visible).filter(element => { const r = element.getBoundingClientRect(); return getComputedStyle(element).position !== 'absolute' && (r.left < -1 || r.right > innerWidth + 1) }).map(element => element.getAttribute('aria-label') || element.textContent)
               const untranslated = [...new Set([
                ...document.body.innerText.split('\n').map(line => line.trim()).filter(line => /[а-яё]/i.test(line)),
                ...controls.filter(visible).flatMap(element => ['aria-label', 'title', 'placeholder'].map(name => element.getAttribute(name)).filter(value => value && /[а-яё]/i.test(value))),
               ])]
               const untranslatedMusic = [...document.querySelectorAll('.track-name,.swing-control,.pads button,.control-heading label,.cue-button span')].filter(element => /^(Kick|Snare|Hi-hat|Hat|Perc|Bass|Keys|Stab|Pitch|Cue)$|^Swing\b/.test(element.textContent.trim())).map(element => element.textContent.trim())
              const luminance = rgb => {
                const linear = rgb.slice(0, 3).map(channel => { const value = channel / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4 })
                return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722
              }
              const rgba = css => css.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]
              const background = element => {
                const chain = []; for (let node = element; node; node = node.parentElement) chain.unshift(node)
                return chain.reduce((base, node) => { const value = rgba(getComputedStyle(node).backgroundColor), alpha = value[3] ?? 1; return base.map((channel, i) => channel * (1 - alpha) + value[i] * alpha) }, [255, 255, 255])
              }
              const preferenceContrast = [...document.querySelectorAll('.portfolio-preferences button')].map(element => {
                const style = getComputedStyle(element), a = luminance(rgba(style.color)), b = luminance(background(element))
                return { name: element.getAttribute('aria-label'), ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height }
              })
              return { overflow: document.documentElement.scrollWidth - innerWidth, outside, untranslated, untranslatedMusic, preferenceContrast, title: document.title, ground: getComputedStyle(document.documentElement).backgroundColor }
            })
            assert.ok(info.overflow <= 1, `${locale} ${theme} ${width}: overflow ${info.overflow}`)
            assert.deepEqual(info.outside, [], `${locale} ${theme} ${width}: clipped controls`)
            for (const control of info.preferenceContrast) { assert.ok(control.ratio >= 4.5, `${app.id} ${locale} ${theme}: ${control.name} contrast ${control.ratio}`); assert.ok(control.width >= 44 && control.height >= 44, 'Preference touch targets') }
            if (locale === 'en' && info.untranslated.length) missing.push({ app: app.id, theme, width, strings: info.untranslated })
            if (locale === 'ru') assert.deepEqual(info.untranslatedMusic, [], `${app.id}: English music labels in Russian interface`)
            const file = `${app.id}-${locale}-${theme}-${width}.png`
            await page.screenshot({ path: resolve(out, file), fullPage: true })
            if (width === 390 && app.id !== 'gallery' && process.argv.includes('--previews')) {
              const directory = resolve(root, `public/previews/${locale}/${theme}`)
              await mkdir(directory, { recursive: true })
              await page.screenshot({ path: resolve(directory, `${app.id}.webp`), type: 'webp' })
            }
            captures.push({ locale, theme, width, file, ...info })
          }
        }
      }
      assert.equal(await page.evaluate(() => performance.timeOrigin), initialTime, 'Preferences must not reload the app')
      await page.reload({ waitUntil: 'networkidle' })
      assert.equal(await page.locator('html').getAttribute('lang'), 'en')
      assert.equal(await page.locator('html').getAttribute('data-appearance'), quick ? 'light' : 'dark')
      await page.locator('.locale-toggle').focus()
      await page.keyboard.press('Enter')
      assert.equal(await page.locator('html').getAttribute('lang'), 'ru', 'Language toggle works from keyboard')
      await page.locator('.appearance-toggle').focus()
      await page.keyboard.press('Space')
      assert.equal(await page.locator('html').getAttribute('data-appearance'), quick ? 'dark' : 'light', 'Theme toggle works from keyboard')
      const crossTab = await context.newPage()
      await crossTab.goto(`${origin}/`, { waitUntil: 'networkidle' })
      await crossTab.locator('.locale-toggle').click()
      await page.waitForFunction(() => document.documentElement.lang === 'en')
      await crossTab.close()
      assert.deepEqual(errors, [])
      results.push({ id: app.id, captures, errors, checks: ['theme and language switches', 'no navigation reload', 'reload persistence', 'keyboard Enter and Space', 'cross-tab synchronization'] })
      console.log(`PASS preferences ${app.id}: ${captures.length} renders`)
    } catch (error) { failures.push({ app: app.id, message: error.stack, errors }); await page.screenshot({ path: resolve(out, `${app.id}-failure.png`) }).catch(() => {}); console.error(`FAIL ${app.id}: ${error.message} ${errors.join('; ')}`) }
    finally { await context.close() }
  }
   await writeFile(resolve(out, quick ? 'inventory.json' : 'results.json'), JSON.stringify({ origin, results, failures, missing }, null, 2))
   if (!quick && results.length) for (const locale of ['ru', 'en']) for (const theme of ['light', 'dark']) {
     const completeApps = results.filter(app => app.captures.some(capture => capture.locale === locale && capture.theme === theme && capture.width === 390))
     const tiles = await Promise.all(completeApps.map(async (app, i) => ({ input: await sharp(resolve(out, `${app.id}-${locale}-${theme}-390.png`)).resize({ width: 260 }).extract({ left: 0, top: 0, width: 260, height: 562 }).png().toBuffer(), left: (i % 4) * 260, top: Math.floor(i / 4) * 562 })))
     if (tiles.length) await sharp({ create: { width: 1040, height: Math.ceil(completeApps.length / 4) * 562, channels: 3, background: theme === 'dark' ? '#171819' : '#f5f5f4' } }).composite(tiles).png().toFile(resolve(out, `overview-${locale}-${theme}.png`))
   }
  console.log(`${results.length}/${apps.length} pages, ${missing.length} untranslated render records`)
  if (failures.length || missing.length) process.exitCode = 1
} finally { await browser.close() }
