import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { checkDownloadProject } from './gallery-contract.mjs'

const require = createRequire(resolve('base/package.json'))
const { chromium } = require('playwright')
const { unzipSync } = require('fflate')
const origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4182'
const out = resolve('artifacts/progrev')
const packageInfo = JSON.parse(await readFile(resolve(out, 'package.json'), 'utf8'))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const results = [], errors = []
try {
  for (const locale of ['ru', 'en']) for (const appearance of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
    await context.addInitScript(({ locale, appearance }) => { localStorage.setItem('portfolio:locale', locale); localStorage.setItem('portfolio:appearance', appearance) }, { locale, appearance })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`${origin}/?section=other`, { waitUntil: 'networkidle' })
      await checkDownloadProject(page, 'progrev', locale)
      await checkDownloadProject(page, 'youtube-parser', locale)
      await checkDownloadProject(page, 'autojointg', locale)
     assert.equal(await page.locator('.download-project').count(), 4)
    assert.equal(await page.locator('.portfolio-empty').count(), 0)
     assert.equal(await page.locator('#progrev .project-download').getAttribute('href'), '/downloads/telegram-account-warmer.zip')
     assert.equal(await page.locator('#progrev details').count(), 2)
    for (const width of [320, 390, 768, 1173, 1440]) {
      await page.setViewportSize({ width, height: width === 1173 ? 984 : width > 700 ? 1000 : 844 })
      await page.evaluate(() => scrollTo(0, 0))
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        escaped: [...document.querySelectorAll('.other-projects h2,.other-projects p,.other-projects li,.other-projects code,.other-projects a,.other-projects summary')].filter(element => { const box = element.getBoundingClientRect(); return box.width > 0 && (box.left < 0 || box.right > innerWidth) }).map(element => element.textContent),
      }))
      assert.equal(layout.overflow, 0)
      assert.deepEqual(layout.escaped, [])
      for (const target of [page.locator('#progrev .project-download'), page.locator('.download-project summary').first(), page.locator('.portfolio-nav a[aria-current="page"]')]) {
        await target.hover()
        const metrics = await target.evaluate(element => {
          const luminance = value => value.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => { channel /= 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4 }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0)
          let parent = element
          while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement
          const foreground = luminance(getComputedStyle(element).color), background = luminance(getComputedStyle(parent).backgroundColor)
          return { contrast: (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05), height: element.getBoundingClientRect().height }
        })
        assert.ok(metrics.contrast >= 4.5 && metrics.height >= 44)
      }
      await page.mouse.move(0, 0)
      await page.screenshot({ path: resolve(out, `other-${locale}-${appearance}-${width}.png`), fullPage: true })
      results.push({ locale, appearance, width, ...layout })
    }
    const summary = page.locator('.download-project summary').first()
    await summary.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('.download-project details').first().evaluate(element => element.open), false)
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    assert.equal(await page.locator('.download-project details').first().evaluate(element => element.open), false)
    await summary.focus()
    await page.keyboard.press('Space')
    assert.equal(await page.locator('.download-project details').first().evaluate(element => element.open), true)

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#progrev .project-download').click()])
     assert.equal(download.suggestedFilename(), 'telegram-account-warmer.zip')
    const bytes = await readFile(await download.path())
    assert.equal(createHash('sha256').update(bytes).digest('hex'), packageInfo.sha256)
    const entries = unzipSync(bytes)
    assert.deepEqual(Object.keys(entries).sort(), packageInfo.files.map(name => `progrev/${name}`).sort())
    for (const [name, contents] of Object.entries(entries)) assert.equal(createHash('sha256').update(contents).digest('hex'), packageInfo.contents[name])
    await page.reload({ waitUntil: 'networkidle' })
     assert.equal(await page.locator('.download-project').count(), 4)
    await page.locator('.portfolio-nav a').nth(2).click()
    const currentLocale = await page.locator('html').getAttribute('lang')
    await checkDownloadProject(page, 'shain', currentLocale)
    await page.goBack()
    await checkDownloadProject(page, 'progrev', currentLocale)
    await context.close()
  }
  assert.deepEqual(errors, [])
   await writeFile(resolve(out, 'verification.json'), JSON.stringify({ origin, results, errors, checks: ['Other projects placement, Shain remains separately in Telegram bots', 'Autojointg is present alongside the existing progrev card', 'Exact progrev copy in RU/EN', 'RU/EN, light/dark, 320/390/768/1173/1440', 'Hover contrast and 44px targets', 'Keyboard disclosure', 'Preferences preserve disclosure state', 'Real telegram-account-warmer.zip download, exact progrev package and all seven file hashes', 'Reload and history'] }, null, 2))
   console.log('PASS Other projects: 20 layouts, progrev ZIP download and 7 file hashes, keyboard, preferences, history and hover contrast')
} finally { await browser.close() }
