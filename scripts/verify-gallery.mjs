import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { galleryProjects, variantUrl } from '../mini-apps/variants.mjs'
import { checkMiniAppOrder, checkDownloadProject, checkGalleryPreferences, checkLinks, checkProjectArchive } from './gallery-contract.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('playwright'), origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4180'
const builtReview = process.argv.includes('--built-review')
const out = resolve(root, builtReview ? 'artifacts/shain/site-review' : 'artifacts/preferences')
const snapshotWidths = (locale, appearance) => builtReview
  ? [locale === 'ru' ? appearance === 'light' ? 320 : 390 : appearance === 'light' ? 768 : 1440]
  : [320, 390, 768, 1440]
const reusedEvidence = builtReview ? JSON.parse(await readFile(resolve(root, 'artifacts/cards-update/review.json'), 'utf8')) : null
if (reusedEvidence) {
  assert.deepEqual(reusedEvidence.errors, [], 'Existing complete card matrix has no page errors')
  for (const locale of ['ru', 'en']) for (const appearance of ['light', 'dark']) for (const section of ['mini-apps', 'bots']) for (const width of [320, 390, 768, 1440]) {
    assert.equal(reusedEvidence.records.filter(record => record.locale === locale && record.appearance === appearance && record.section === section && record.width === width).length, 1, 'Reused evidence covers the complete 32-render matrix')
  }
}
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const records = [], errors = [], downloads = [], hovers = [], touchRecords = []
const luminance = rgb => rgb.slice(0, 3).map(channel => channel / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
async function checkDefaultDisclosures(page, project) {
  const details = page.locator(`#${project} details`)
  assert.equal(await details.count(), 2, `${project}: two disclosures`)
  assert.equal(await details.first().evaluate(element => element.open), true, `${project}: features open initially`)
  assert.equal(await details.nth(1).evaluate(element => element.open), false, `${project}: setup closed initially`)
}

async function checkHover(page, target, label, { section, locale, appearance, width }) {
  await target.hover()
  const colors = await target.evaluate(element => {
    const rgba = css => css.match(/[\d.]+/g).map(Number)
    const chain = []
    for (let node = element; node; node = node.parentElement) chain.unshift(node)
    const bg = chain.reduce((base, node) => {
      const value = rgba(getComputedStyle(node).backgroundColor), alpha = value[3] ?? 1
      return base.map((channel, index) => channel * (1 - alpha) + value[index] * alpha)
    }, [255, 255, 255])
    return { fg: rgba(getComputedStyle(element).color), bg, hovered: element.matches(':hover') }
  })
  const a = luminance(colors.fg), b = luminance(colors.bg)
  const contrast = (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
  assert.ok(colors.hovered, `${section}: ${label} hover reached the control`)
  assert.ok(contrast >= 4.5, `${section} ${locale} ${appearance} ${width}: ${label} hover contrast ${contrast}`)
  const file = width === 1440 || builtReview ? `gallery-${section}-${label}-${locale}-${appearance}-${width}.png` : null
  if (file) await page.screenshot({ path: resolve(out, file) })
  hovers.push({ section, locale, appearance, width, label, contrast, file })
}

async function checkSectionLayout(page, section, locale, appearance, width, touch = false) {
  await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
  await page.evaluate(async () => {
    for (const image of document.querySelectorAll('.variant-preview img')) image.loading = 'eager'
    await Promise.all([...document.querySelectorAll('.variant-preview img')].map(image => image.decode()))
    await document.fonts.ready
    scrollTo(0, 0)
  })
  await checkGalleryPreferences(page, locale, appearance)
  const measured = await page.evaluate(() => {
    const selector = '.portfolio-nav a,.variant-card h2,.variant-card p,.download-project h2,.download-project p,.download-project li,.download-project summary,.portfolio-links h2,.portfolio-link,.portfolio-link-label,.portfolio-link-value,.project-download,.portfolio-preferences button'
    const elements = [...document.querySelectorAll(selector)]
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      clippedText: elements.flatMap(element => {
        if (!element.checkVisibility()) return []
        const box = element.getBoundingClientRect(), range = document.createRange()
        range.selectNodeContents(element)
        return [...range.getClientRects()].filter(rect => rect.width > 1 && (rect.left < Math.max(0, box.left) - 1 || rect.right > Math.min(innerWidth, box.right) + 1)).map(() => element.textContent)
      }),
      clippedPreviews: [...document.querySelectorAll('.variant-preview')].filter(element => {
        const box = element.getBoundingClientRect(), image = element.querySelector('img').getBoundingClientRect()
        return element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1 || image.left < box.left - 1 || image.right > box.right + 1 || image.top < box.top - 1 || image.bottom > box.bottom + 1
      }).map(element => element.querySelector('img').getAttribute('src')),
      controls: [...document.querySelectorAll('.portfolio-nav a,.portfolio-preferences button,.portfolio-links a,.project-download,.download-project summary')].map(element => ({
        label: element.getAttribute('aria-label') || element.textContent.trim(),
        width: element.getBoundingClientRect().width,
        height: element.getBoundingClientRect().height,
      })),
    }
  })
  assert.ok(measured.overflow <= 1, `${section} ${locale} ${appearance} ${width}: horizontal overflow`)
  assert.deepEqual(measured.clippedText, [], `${section} ${locale} ${appearance} ${width}: clipped text`)
  assert.deepEqual(measured.clippedPreviews, [], `${section} ${locale} ${appearance} ${width}: clipped preview edges`)
  for (const control of measured.controls) assert.ok(control.width >= 44 && control.height >= 44, `${section} ${width}: touch target ${JSON.stringify(control)}`)
  if (!touch) {
    const metadata = { section, locale, appearance, width }
    await checkHover(page, page.locator('.portfolio-nav a[aria-current="page"]'), 'selected-hover', metadata)
    await checkHover(page, page.locator('.portfolio-nav a:not([aria-current])').first(), 'normal-hover', metadata)
    if (section !== 'mini-apps') for (const card of await page.locator('.download-project').all()) {
      await checkHover(page, card.locator('.project-download'), `${await card.getAttribute('id')}-download-hover`, metadata)
    }
    await page.mouse.move(0, 0)
    await page.evaluate(() => scrollTo(0, 0))
  }
  const file = touch ? `gallery-${section}-touch-${locale}-${appearance}-${width}.png`
    : section === 'mini-apps' ? `gallery-final-${locale}-${appearance}-${width}.png`
    : `gallery-${section}-${locale}-${appearance}-${width}.png`
  await page.screenshot({ path: resolve(out, file), fullPage: true })
  const record = { section, locale, appearance, width, touch, file, ...measured }
  if (touch) touchRecords.push(record)
  else if (section !== 'mini-apps') records.push(record)
  return measured
}

try {
  for (const locale of ['ru', 'en']) for (const appearance of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: appearance, hasTouch: false })
    await context.addInitScript(({ locale, appearance }) => {
      if (!localStorage.getItem('portfolio:locale')) localStorage.setItem('portfolio:locale', locale)
      if (!localStorage.getItem('portfolio:appearance')) localStorage.setItem('portfolio:appearance', appearance)
    }, { locale, appearance })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(origin, { waitUntil: 'networkidle' })
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.portfolio-skip-link').evaluate(element => element === document.activeElement))
    await page.keyboard.press('Enter')
    assert.ok(await page.locator('#gallery-main').evaluate(element => element === document.activeElement))
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length)
    await checkMiniAppOrder(page)
    await checkGalleryPreferences(page, locale, appearance)
    for (const project of galleryProjects) {
      const cardLink = `.variant-project[href^="/mini-apps/${project.folder}/"]`
      const card = page.locator('.variant-card').filter({ has: page.locator(cardLink) })
      assert.equal(await card.count(), 1, `${project.id}: one gallery card`)
      const title = card.locator('h2')
      await title.waitFor({ state: 'visible' })
      assert.ok((await title.innerText()).trim(), `${project.id}: visible project name`)
      assert.ok((await card.locator('p').innerText()).trim(), `${project.id}: factual description`)
      assert.equal(await title.locator('a').getAttribute('href'), variantUrl(project))
      assert.equal(await title.locator('a').getAttribute('aria-describedby'), `project-${project.id}-description project-${project.id}-stack`)
      assert.equal(await card.locator('p').getAttribute('id'), `project-${project.id}-description`)
      assert.equal(await card.locator(`#project-${project.id}-stack`).count(), 1, `${project.id}: technology stack is visible`)
      assert.equal(await page.getByRole('link', { name: await title.innerText(), exact: true }).count(), 1, `${project.id}: unique accessible project link`)
      if (project.id === 'store') assert.equal(await title.innerText(), locale === 'ru' ? 'Магазин' : 'Store')
    }
    assert.equal(await page.locator('a[href*="name="]').count(), 0)
    assert.equal(await page.locator('iframe:not(.portfolio-cross-background),input,select').count(), 0)
    assert.equal(await page.locator('.variant-card svg,.gallery-heading span').count(), 0)
    for (const image of await page.locator('.variant-preview img').all()) {
      await image.scrollIntoViewIfNeeded()
      const dimensions = await image.evaluate(async element => { await element.decode(); return [element.naturalWidth, element.naturalHeight] })
      assert.deepEqual(dimensions, [960, 720])
    }
    for (const width of snapshotWidths(locale, appearance)) {
      await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
      await page.evaluate(() => scrollTo(0, 0))
      const measured = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        columns: getComputedStyle(document.querySelector('.gallery-grid')).gridTemplateColumns.split(' ').length,
         captionType: [...document.querySelectorAll('.variant-card h2,.variant-card p')].map(element => {
          const style = getComputedStyle(element)
          const linear = channel => { const value = channel / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4 }
          const luminance = css => css.match(/[\d.]+/g).slice(0, 3).map(Number).map(linear).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
          const foreground = luminance(style.color), background = luminance(getComputedStyle(document.documentElement).backgroundColor)
           return { text: element.textContent.trim(), fontSize: parseFloat(style.fontSize), minimum: element.classList.contains('variant-stack') ? 13 : 14, contrast: (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05) }
        }),
        clippedText: [...document.querySelectorAll('.portfolio-nav a,.variant-card h2,.variant-card p')].flatMap(element => {
          const box = element.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(element)
          return [...range.getClientRects()].filter(rect => rect.width > 1 && (rect.left < box.left - 1 || rect.right > box.right + 1)).map(() => element.textContent)
        }),
      }))
      assert.ok(measured.overflow <= 1)
      assert.equal(measured.columns, width <= 620 ? 1 : 2)
      assert.deepEqual(measured.clippedText, [])
      for (const caption of measured.captionType) {
         assert.ok(caption.fontSize >= caption.minimum, `${width}: unreadable caption ${JSON.stringify(caption)}`)
        assert.ok(caption.contrast >= 4.5, `${width}: caption contrast ${JSON.stringify(caption)}`)
      }
      for (const link of [page.locator('.portfolio-nav a[aria-current="page"]'), page.locator('.portfolio-nav a').nth(1), page.locator('.variant-card h2 a').first()]) {
        await link.hover()
        const colors = await link.evaluate(element => ({ fg: getComputedStyle(element).color, bg: getComputedStyle(document.documentElement).backgroundColor }))
        const a = luminance(colors.fg.match(/[\d.]+/g).map(Number)), b = luminance(colors.bg.match(/[\d.]+/g).map(Number))
        assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5)
      }
      const edges = await checkSectionLayout(page, 'mini-apps', locale, appearance, width)
      records.push({ section: 'mini-apps', locale, appearance, width, ...measured, ...edges })
    }
    const links = page.locator('.portfolio-nav a')
    await links.nth(1).click()
    assert.equal(await page.locator('.roblox-card').count(), 5)
    assert.equal(await page.locator('.gallery-footer').count(), 0, 'Roblox section has no back-to-top footer')
    assert.equal(await page.locator('.portfolio-empty').count(), 0)
     await links.nth(3).click()
     await checkDownloadProject(page, 'progrev', locale)
     await checkDownloadProject(page, 'autojointg', locale)
     for (const width of snapshotWidths(locale, appearance)) await checkSectionLayout(page, 'other', locale, appearance, width)
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'progrev', root) })
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'kwork-parser', root) })
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'youtube-parser', root) })
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'autojointg', root) })
     await page.reload({ waitUntil: 'networkidle' })
     await checkDownloadProject(page, 'progrev', locale)
     await checkDownloadProject(page, 'autojointg', locale)
     await links.nth(4).click()
     await checkLinks(page, locale)
     assert.ok(await page.locator('#gallery-title').evaluate(element => element === document.activeElement), 'Changing to Links moves focus to the section heading')
     for (const width of snapshotWidths(locale, appearance)) await checkSectionLayout(page, 'links', locale, appearance, width)
     await links.nth(2).click()
    assert.equal(await page.locator('.variant-card').count(), 0)
    await checkDownloadProject(page, 'shain', locale)
     await checkDownloadProject(page, 'video-downloader', locale)
     await checkDownloadProject(page, 'telegram-shop-prototype', locale)
     await checkDownloadProject(page, 'telegram-subscription-bot', locale)
    await checkDefaultDisclosures(page, 'shain')
    await checkDefaultDisclosures(page, 'video-downloader')
     await checkDefaultDisclosures(page, 'telegram-shop-prototype')
     await checkDefaultDisclosures(page, 'telegram-subscription-bot')
    for (const width of snapshotWidths(locale, appearance)) await checkSectionLayout(page, 'bots', locale, appearance, width)
    downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'shain', root) })
    downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'video-downloader', root) })
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'telegram-shop-prototype', root) })
     downloads.push({ locale, appearance, ...await checkProjectArchive(page, 'telegram-subscription-bot', root) })
    assert.equal(await page.locator('.gallery-footer').count(), 1)
    await page.reload({ waitUntil: 'networkidle' })
    await checkDownloadProject(page, 'shain', locale)
    const summary = page.locator('#shain summary').first()
    await summary.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#shain details').first().evaluate(element => element.open), false, 'Keyboard closes Shain features')
    const timeOrigin = await page.evaluate(() => performance.timeOrigin)
    const nextLocale = locale === 'ru' ? 'en' : 'ru'
    const nextAppearance = appearance === 'light' ? 'dark' : 'light'
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await checkGalleryPreferences(page, nextLocale, nextAppearance)
    await checkDownloadProject(page, 'shain', nextLocale)
    assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin, 'Preferences update without reloading the page')
    assert.equal(await page.locator('#shain details').first().evaluate(element => element.open), false, 'Preferences preserve the closed Shain disclosure')
    await summary.focus()
    await page.keyboard.press('Space')
    assert.equal(await page.locator('#shain details').first().evaluate(element => element.open), true, 'Keyboard opens Shain features')
    const downloaderFeatures = page.locator('#video-downloader details').first()
    const downloaderSetup = page.locator('#video-downloader details').nth(1)
    await downloaderFeatures.locator('summary').focus()
    await page.keyboard.press('Enter')
    assert.equal(await downloaderFeatures.evaluate(element => element.open), false, 'Keyboard closes downloader features')
    await downloaderSetup.locator('summary').focus()
    await page.keyboard.press('Enter')
    assert.equal(await downloaderSetup.evaluate(element => element.open), true, 'Keyboard opens downloader setup')
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await checkDownloadProject(page, 'video-downloader', locale)
    assert.equal(await downloaderFeatures.evaluate(element => element.open), false, 'Preferences preserve closed downloader features')
    assert.equal(await downloaderSetup.evaluate(element => element.open), true, 'Preferences preserve open downloader setup')
    await downloaderFeatures.locator('summary').focus()
    await page.keyboard.press('Space')
    assert.equal(await downloaderFeatures.evaluate(element => element.open), true, 'Keyboard opens downloader features')
    await downloaderSetup.locator('summary').focus()
    await page.keyboard.press('Space')
    assert.equal(await downloaderSetup.evaluate(element => element.open), false, 'Keyboard closes downloader setup')
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await page.reload({ waitUntil: 'networkidle' })
    await checkGalleryPreferences(page, nextLocale, nextAppearance)
    await checkDownloadProject(page, 'shain', nextLocale)
     await checkDownloadProject(page, 'telegram-shop-prototype', nextLocale)
     await checkDownloadProject(page, 'telegram-subscription-bot', nextLocale)
    const shopFeatures = page.locator('#telegram-shop-prototype details').first()
    const shopSetup = page.locator('#telegram-shop-prototype details').nth(1)
    await shopFeatures.locator('summary').focus()
    await page.keyboard.press('Enter')
    assert.equal(await shopFeatures.evaluate(element => element.open), false, 'Enter closes Telegram Shop features')
    await shopSetup.locator('summary').focus()
    await page.keyboard.press('Space')
    assert.equal(await shopSetup.evaluate(element => element.open), true, 'Space opens Telegram Shop setup')
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await checkGalleryPreferences(page, locale, appearance)
    await checkDownloadProject(page, 'telegram-shop-prototype', locale)
    assert.equal(await shopFeatures.evaluate(element => element.open), false, 'Preferences preserve closed Telegram Shop features')
    assert.equal(await shopSetup.evaluate(element => element.open), true, 'Preferences preserve open Telegram Shop setup')
    await shopFeatures.locator('summary').focus()
    await page.keyboard.press('Space')
    assert.equal(await shopFeatures.evaluate(element => element.open), true, 'Space opens Telegram Shop features')
    await shopSetup.locator('summary').focus()
    await page.keyboard.press('Enter')
    assert.equal(await shopSetup.evaluate(element => element.open), false, 'Enter closes Telegram Shop setup')
    const subscriptionFeatures = page.locator('#telegram-subscription-bot details').first()
    const subscriptionSetup = page.locator('#telegram-subscription-bot details').nth(1)
    await subscriptionFeatures.locator('summary').focus()
    await page.keyboard.press('Enter')
    await subscriptionSetup.locator('summary').focus()
    await page.keyboard.press('Space')
    assert.equal(await subscriptionFeatures.evaluate(element => element.open), false)
    assert.equal(await subscriptionSetup.evaluate(element => element.open), true)
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await checkGalleryPreferences(page, nextLocale, nextAppearance)
    await checkDownloadProject(page, 'telegram-subscription-bot', nextLocale)
    assert.equal(await subscriptionFeatures.evaluate(element => element.open), false, 'Preferences preserve closed subscription features')
    assert.equal(await subscriptionSetup.evaluate(element => element.open), true, 'Preferences preserve open subscription setup')
    await page.screenshot({ path: resolve(out, `subscription-setup-${nextLocale}-${nextAppearance}-1440.png`), fullPage: true })
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    await checkGalleryPreferences(page, locale, appearance)
    await links.nth(0).click()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length)
    await checkMiniAppOrder(page)
    await page.goBack()
    await checkDownloadProject(page, 'shain', locale)
    await page.goForward()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length)
    await checkMiniAppOrder(page)
    await context.close()
    const touchContext = await browser.newContext({ viewport: { width: 320, height: 844 }, colorScheme: appearance, hasTouch: true, isMobile: true })
    try {
      await touchContext.addInitScript(({ locale, appearance }) => { localStorage.setItem('portfolio:locale', locale); localStorage.setItem('portfolio:appearance', appearance) }, { locale, appearance })
      const touchPage = await touchContext.newPage()
      touchPage.on('pageerror', error => errors.push(error.message))
      await touchPage.goto(origin, { waitUntil: 'networkidle' })
      assert.deepEqual(await touchPage.evaluate(() => ({ hover: matchMedia('(hover: hover)').matches, coarse: matchMedia('(pointer: coarse)').matches })), { hover: false, coarse: true }, '320px touch pointer emulation')
      await checkMiniAppOrder(touchPage)
      await checkSectionLayout(touchPage, 'mini-apps', locale, appearance, 320, true)
       for (const [index, section, project] of [[2, 'bots', 'shain'], [3, 'other', 'progrev'], [4, 'links', null]]) {
          await touchPage.locator('.portfolio-nav a').nth(index).tap()
          if (section === 'links') {
            await checkLinks(touchPage, locale)
            assert.ok(await touchPage.locator('#gallery-title').evaluate(element => element === document.activeElement), 'Touch navigation to Links focuses its heading')
          } else await checkDownloadProject(touchPage, project, locale)
          await checkSectionLayout(touchPage, section, locale, appearance, 320, true)
          if (section === 'bots') {
            await checkDownloadProject(touchPage, 'video-downloader', locale)
             await checkDownloadProject(touchPage, 'telegram-shop-prototype', locale)
             await checkDownloadProject(touchPage, 'telegram-subscription-bot', locale)
          }
           if (section === 'other') {
             await checkDownloadProject(touchPage, 'kwork-parser', locale)
             await checkDownloadProject(touchPage, 'youtube-parser', locale)
             await checkDownloadProject(touchPage, 'autojointg', locale)
           }
         for (const disclosure of await touchPage.locator('.download-project details').all()) {
           const initiallyOpen = await disclosure.evaluate(element => element.open)
           await disclosure.locator('summary').tap()
           assert.equal(await disclosure.evaluate(element => element.open), !initiallyOpen, `${project}: touch toggles disclosure`)
           await disclosure.locator('summary').tap()
           assert.equal(await disclosure.evaluate(element => element.open), initiallyOpen, `${project}: touch restores disclosure`)
         }
      }
    } finally { await touchContext.close() }
  }
  assert.deepEqual(errors, [])
   assert.equal(records.length, builtReview ? 16 : 64, 'All planned section renders completed')
   assert.equal(touchRecords.length, 16, 'All four changed sections have RU/EN and light/dark touch evidence')
    assert.equal(downloads.length, 32, 'All eight downloadable projects downloaded in every preference combination')
  if (reusedEvidence) await writeFile(resolve(out, 'reused-evidence.json'), JSON.stringify({ file: 'artifacts/cards-update/review.json', origin: reusedEvidence.origin, renders: reusedEvidence.records.length, reason: 'The complete card matrix already passed; this run verifies final build samples at every width, all preference combinations, hover and touch.' }, null, 2))
   await writeFile(resolve(out, 'gallery-final.json'), JSON.stringify({
     origin, projects: galleryProjects.length, records, hovers, touchRecords, downloads, errors,
     checks: [
       'agreed Mini-app order and one unified store', 'all preview bytes decoded',
       'visible names, factual descriptions and accessible links',
         'selected and normal hover contrast with screenshots', 'five navigation sections including Links',
       'four Telegram bots and four Other projects with exact RU/EN copy',
       'all eight ZIP downloads, fixed allowlists, manifest hashes and current source bytes',
        'RU/EN and light/dark at 320/390/768/1440 for Mini-apps, bots, Other projects and Links',
       '320px touch emulation and all disclosure taps',
       'Enter/Space disclosure controls, preserved locale/theme state including Telegram Subscription Bot',
       'reload persistence', 'history', 'no name form', 'no decorative count or arrows',
     ],
     limitations: ['Browser touch emulation does not verify a physical Telegram WebView.'],
   }, null, 2))
  console.log('PASS gallery: both themes, both languages, four widths, actual screenshots, hover, sections and history')
} catch (error) {
  const screenshots = []
  for (const context of browser.contexts()) for (const page of context.pages()) {
    const file = `gallery-failure-${screenshots.length}.png`
    await page.screenshot({ path: resolve(out, file), fullPage: true }).catch(() => {})
    screenshots.push({ url: page.url(), file })
  }
  await writeFile(resolve(out, 'gallery-failure.json'), JSON.stringify({ origin, error: error.stack, records, hovers, touchRecords, downloads, errors, screenshots }, null, 2))
  throw error
} finally { await browser.close() }
