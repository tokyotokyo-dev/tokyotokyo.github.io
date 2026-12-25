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
const coreProducts = [
  {
    id: 'saint-quests', name: 'Saint Quests',
    summary: {
      ru: 'Сценарии для квестов Discord, прогресс по профилям и учёт наград.',
      en: 'Run Discord quest scenarios and track progress and rewards by profile.',
    },
    description: {
      ru: 'Saint Quests запускает сценарии для квестов Discord, отслеживает прогресс в отдельных профилях и сохраняет награды на компьютере.',
      en: 'A local-first desktop suite for running automated scenario pipelines, tracking progress across isolated profiles, and managing collected rewards with OS-level encryption (safeStorage) and SOCKS5/HTTP proxy routing.',
    },
    screenshots: [
      ['run-dark-ru.webp', 'run-dark-en.webp', 'Запуск и прогресс задач', 'Run and task progress'],
      ['rewards-dark-ru.webp', 'rewards-dark-en.webp', 'Награды и статусы выдачи', 'Rewards and claim status'],
      ['journal-dark-ru.webp', 'journal-dark-en.webp', 'Журнал событий', 'Event journal'],
      ['export-dark-ru.webp', 'export-dark-en.webp', 'Экспорт наград', 'Export rewards'],
      ['run-light-ru.webp', 'run-light-en.webp', 'Запуск в светлой теме', 'Run in light mode'],
      ['about-light-ru.webp', 'about-light-en.webp', 'О приложении', 'About'],
    ],
  },
  {
    id: 'sainthours', name: 'Saint Hours',
    summary: {
      ru: 'Управление собственными Steam-аккаунтами и игровыми сессиями.',
      en: 'Manage your own Steam accounts and game sessions.',
    },
    description: {
      ru: 'Настольное приложение для управления собственными Steam-аккаунтами и игровыми сессиями. Добавляйте аккаунты, выбирайте доступные игры, запускайте и останавливайте активность, а также просматривайте историю и логи.',
      en: 'A desktop app for managing your own Steam accounts and game sessions. Add accounts, choose available games, start or stop activity, and review history and logs.',
    },
    screenshots: [
      ['accounts-ru.webp', 'accounts-en.webp', 'Аккаунты и активные сессии', 'Accounts and active sessions'],
      ['games-ru.webp', 'games-en.webp', 'Библиотека игр', 'Game library'],
      ['statistics-ru.webp', 'statistics-en.webp', 'Статистика за неделю', 'Weekly statistics'],
      ['settings-ru.webp', 'settings-en.webp', 'Настройки', 'Settings'],
      ['logs-ru.webp', 'logs-en.webp', 'Логи сессий', 'Session logs'],
      ['proxies-ru.webp', 'proxies-en.webp', 'Настройки прокси', 'Proxy settings'],
    ],
  },
]

async function checkCoreProductTiles(page, locale, touch = false) {
  assert.equal(await page.locator('.core-product-tile').count(), coreProducts.length, 'Core Products opens on two product tiles')
  assert.equal(await page.locator('.core-product-detail').count(), 0, 'Product detail starts closed')
  assert.equal(await page.locator('.portfolio-empty').count(), 0, 'Core Products has product work')
  assert.deepEqual(await page.locator('.core-product-tile h2').allTextContents(), coreProducts.map(product => product.name))
  if (!touch) await page.mouse.move(0, 0)
  for (const product of coreProducts) {
    const card = page.locator(`#core-product-tile-${product.id}`)
    const link = card.locator('.core-product-tile-link')
    assert.equal(await card.locator('h2').innerText(), product.name)
    assert.equal(await card.locator('p').innerText(), product.summary[locale], `${product.id}: localized factual summary`)
    assert.equal(await link.getAttribute('href'), `/?section=core-products&product=${product.id}`)
    assert.equal(await link.getAttribute('aria-labelledby'), `${product.id}-tile-title`)
    assert.equal(await link.getAttribute('aria-describedby'), `${product.id}-tile-summary`)
    if (!touch) assert.equal(await link.evaluate(element => getComputedStyle(element.querySelector('h2')).textDecorationLine), 'none', `${product.id}: tile starts without hover underline`)
    const image = card.locator('.core-product-tile-preview img')
    assert.equal(await image.getAttribute('src'), `/core-products/${product.id}/${product.screenshots[0][locale === 'ru' ? 0 : 1]}`)
    assert.equal(await image.getAttribute('alt'), `${product.name}: ${product.screenshots[0][locale === 'ru' ? 2 : 3]}`)
    const dimensions = await image.evaluate(async element => { await element.decode(); return [element.naturalWidth, element.naturalHeight] })
    assert.ok(dimensions[0] > 0 && dimensions[1] > 0, `${product.id}: local lead screenshot decodes`)
  }
}

async function checkKeyboardFocus(target, label) {
  const visible = await target.evaluate(element => {
    const style = getComputedStyle(element), box = element.getBoundingClientRect()
    const margin = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
    return element === document.activeElement && element.matches(':focus-visible') &&
      style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 &&
      box.top >= margin && box.bottom <= innerHeight - margin && box.left >= margin && box.right <= innerWidth - margin
  })
  assert.ok(visible, `${label}: focused control and focus indicator are visible`)
}

async function checkProductSkipLink(page) {
  const url = page.url()
  await page.locator('.portfolio-skip-link').press('Enter')
  assert.equal(page.url(), url, 'Skipping navigation keeps the current product history entry')
  assert.ok(await page.locator('#gallery-main').evaluate(main => main === document.activeElement))
  await page.keyboard.press('Tab')
  await checkKeyboardFocus(page.locator('.core-product-detail-back'), 'Tab after skipping navigation')
}

async function checkCoreProductDetail(page, product, locale, appearance, width, touch) {
  const productId = product.id
  const section = `core-product-${productId}`
  assert.equal(new URL(page.url()).searchParams.get('section'), 'core-products')
  assert.equal(new URL(page.url()).searchParams.get('product'), productId, `${productId}: detail is addressable`)
  assert.equal(await page.locator('.core-product-tile').count(), 0, 'Tiles are replaced by the selected product detail')
  const back = page.locator('.core-product-detail-back')
  assert.equal(await back.innerText(), locale === 'ru' ? 'Назад' : 'Back')
  assert.equal(await back.getAttribute('href'), '/?section=core-products')
  assert.equal(await back.locator('svg[aria-hidden="true"]').count(), 1, `${productId}: SVG back arrow`)
  assert.ok(await back.evaluate(element => element === document.activeElement), `${productId}: focus starts before the thumbnails`)
  const card = page.locator(`#${productId}-detail`)
  assert.equal(await card.count(), 1)
  assert.equal(await card.locator('h2').innerText(), product.name)
  const description = await card.locator(`#${productId}-detail-description`).innerText()
  assert.equal(description, product.description[locale], `${productId}: exact localized product description`)
  const caption = await card.locator('.core-product-gallery figcaption').innerText()
  assert.match(caption, locale === 'ru' ? /демонстрационные данные/ : /demo data/)
  const limit = await card.locator('.core-product-limit').innerText()
  if (productId === 'saint-quests') {
    assert.match(limit, /safeStorage/)
    assert.match(limit, /HTTP.*SOCKS5/)
    assert.match(limit, locale === 'ru' ? /Сценарный движок/ : /scenario engine/)
    assert.match(description, locale === 'ru' ? /отдельных профилях/ : /isolated profiles/)
    assert.doesNotMatch(await card.innerText(), /не связывает профили|does not link profiles|manually tracking|ручного учёта/i)
  } else {
    assert.match(limit, /Valve/)
    if (locale === 'en') assert.match(caption, /app is in Russian.*translated/)
    assert.doesNotMatch(await card.innerText(), /браузерный предпросмотр|browser preview/i)
    assert.match(description, locale === 'ru' ? /игровыми сессиями/ : /game sessions/)
    assert.match(description, locale === 'ru' ? /собственными Steam-аккаунтами/ : /your own Steam accounts/i)
    assert.match(description, locale === 'ru' ? /историю и логи/ : /history and logs/)
  }
  assert.equal(await card.locator('.core-product-detail-copy a').count(), 0, 'Description contains no links')
  assert.equal(await card.locator('.core-product-features li').count(), productId === 'saint-quests' ? 4 : 5, `${productId}: factual localized feature list`)
  const expectedStack = productId === 'saint-quests'
    ? 'Electron · React · TypeScript · SQLite · safeStorage · SOCKS5'
    : 'Electron · React · TypeScript · Zustand · SQLite · steam-user · steam-session · steam-totp · Vite'
  assert.equal(await card.locator('.core-product-stack').innerText(), expectedStack, `${productId}: source-verified technology stack`)
  const mainImage = card.locator('.core-product-main-image img')
  const buttons = card.locator('.core-product-screen')
  const lead = `/core-products/${productId}/${product.screenshots[0][locale === 'ru' ? 0 : 1]}`
  assert.equal(await buttons.count(), product.screenshots.length, `${productId}: one selector per screenshot`)
  assert.equal(await card.locator('.core-product-screen[aria-pressed="true"]').count(), 1, `${productId}: one screenshot initially selected`)
  assert.equal(await mainImage.getAttribute('src'), lead, `${productId}: lead screenshot on entry`)
  const frames = []
  let focusCapture
  if (!touch) {
    await page.mouse.move(0, 0)
    for (let index = 0; index < product.screenshots.length; index++) {
      const button = buttons.nth(index)
      const key = index % 2 ? 'Space' : 'Enter'
      await page.keyboard.press('Tab')
      await page.keyboard.press(key)
      await checkKeyboardFocus(button, `${section} ${width}: thumbnail ${index + 1} after ${key}`)
      assert.equal(await button.getAttribute('aria-pressed'), 'true', `${productId}: ${key} selects a screenshot`)
      assert.equal(await mainImage.getAttribute('src'), await button.locator('img').getAttribute('src'))
    }
    if (width >= 768) {
      await mainImage.evaluate(image => image.decode())
      focusCapture = `gallery-${section}-focus-${locale}-${appearance}-${width}.png`
      await page.screenshot({ path: resolve(out, focusCapture) })
    }
  }
  for (let index = 0; index < product.screenshots.length; index++) {
    const [ruFile, enFile, ruLabel, enLabel] = product.screenshots[index]
    const file = locale === 'ru' ? ruFile : enFile
    const expectedLabel = locale === 'ru' ? ruLabel : enLabel
    const button = buttons.nth(index)
    assert.equal(await button.getAttribute('aria-label'), `${expectedLabel} (${index + 1} ${locale === 'ru' ? 'из' : 'of'} ${product.screenshots.length})`)
    assert.equal(await button.getAttribute('aria-controls'), `${productId}-detail-image`)
    assert.equal(await button.locator('img').getAttribute('alt'), '')
    assert.equal(await button.locator('img').getAttribute('src'), `/core-products/${productId}/${file}`)
    if (touch) await button.tap()
    else await button.click()
    assert.equal(await mainImage.getAttribute('src'), `/core-products/${productId}/${file}`, `${productId}: selecting ${file} updates the main screenshot`)
    assert.equal(await mainImage.getAttribute('alt'), `${product.name}: ${expectedLabel}`)
    assert.equal(await button.getAttribute('aria-pressed'), 'true')
    assert.equal(await card.locator('.core-product-screen[aria-pressed="true"]').count(), 1, `${productId}: one screenshot is selected`)
    const frame = await card.evaluate(async element => {
      const main = element.querySelector('.core-product-main-image img')
      const thumbnail = element.querySelector('.core-product-screen[aria-pressed="true"] img')
      await Promise.all([main.decode(), thumbnail.decode()])
      function bounds(image) {
        const box = image.parentElement.getBoundingClientRect(), rect = image.getBoundingClientRect()
        const style = getComputedStyle(image.parentElement)
        const inset = side => parseFloat(style[`border${side}Width`]) + parseFloat(style[`padding${side}`])
        const edgeError = Math.max(
          Math.abs(rect.left - box.left - inset('Left')), Math.abs(box.right - rect.right - inset('Right')),
          Math.abs(rect.top - box.top - inset('Top')), Math.abs(box.bottom - rect.bottom - inset('Bottom')),
        )
        return { width: rect.width, height: rect.height, fit: getComputedStyle(image).objectFit, edgeError }
      }
      return { naturalWidth: main.naturalWidth, naturalHeight: main.naturalHeight, main: bounds(main), thumbnail: bounds(thumbnail) }
    })
    const label = `${productId}/${file} ${width}`
    for (const kind of ['main', 'thumbnail']) {
      const bounds = frame[kind]
      assert.equal(bounds.fit, 'contain', `${label}: ${kind} keeps the whole image`)
      assert.ok(bounds.width > 0 && bounds.height > 0 && bounds.edgeError < 0.5, `${label}: ${kind} must fit its content box ${JSON.stringify(bounds)}`)
    }
    assert.ok(Math.abs(frame.main.height - frame.main.width * frame.naturalHeight / frame.naturalWidth) < 0.5, `${label}: natural aspect ratio`)
    if (file.startsWith('statistics-') || file.startsWith('about-')) {
      if (!touch) await page.mouse.move(0, 0)
      frame.capture = `gallery-${section}-${file.split('-')[0]}${touch ? '-touch' : ''}-${locale}-${appearance}-${width}.png`
      await page.screenshot({ path: resolve(out, frame.capture), fullPage: true })
    }
    frames.push({ file, ...frame })
  }
  if (touch) await buttons.first().tap()
  else await buttons.first().click()
  assert.equal(await mainImage.getAttribute('src'), lead, `${productId}: selection returns to the lead screenshot`)
  const layout = await card.evaluate(element => {
    const gallery = element.querySelector('.core-product-gallery').getBoundingClientRect()
    const copy = element.querySelector('.core-product-detail-copy').getBoundingClientRect()
    const columns = getComputedStyle(element.querySelector('.core-product-screens')).gridTemplateColumns.split(' ').length
    return { stacked: copy.top >= gallery.bottom && copy.left === gallery.left, adjacent: copy.left >= gallery.right && copy.top === gallery.top, copyWidth: copy.width, columns }
  })
  assert.ok(width <= 1000 ? layout.stacked : layout.adjacent && layout.copyWidth >= 280, `${section} ${width}: readable description placement`)
  assert.equal(layout.columns, width <= 1000 ? 3 : 6, `${section} ${width}: thumbnail grid`)
  await checkSectionLayout(page, section, locale, appearance, width, touch, { layout, frames, focusCapture })
  if (touch) await back.tap()
  else await back.click()
  await page.locator('.core-products-grid').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('section'), 'core-products')
  assert.equal(new URL(page.url()).searchParams.has('product'), false, `${productId}: Back clears the product route`)
  assert.ok(await page.locator(`#core-product-tile-${productId} .core-product-tile-link`).evaluate(link => link === document.activeElement), `${productId}: Back restores tile focus`)
  await checkCoreProductTiles(page, locale, touch)
}

async function checkCoreProductsAtWidth(page, locale, appearance, width, touch = false) {
  await checkSectionLayout(page, 'core-products', locale, appearance, width, touch)
  const columns = await page.locator('.core-products-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length)
  assert.equal(columns, width <= 620 ? 1 : 2, `Core Products ${width}: tile columns`)
  for (const product of coreProducts) {
    const tile = page.locator(`#core-product-tile-${product.id} .core-product-tile-link`)
    if (touch) await tile.tap()
    else await tile.click()
    await checkCoreProductDetail(page, product, locale, appearance, width, touch)
  }
}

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
    const style = getComputedStyle(element)
    const fg = rgba(element.matches('.core-product-screen') ? style.borderTopColor : style.color)
    return { fg, bg, hovered: element.matches(':hover') }
  })
  const a = luminance(colors.fg), b = luminance(colors.bg)
  const contrast = (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
  assert.ok(colors.hovered, `${section}: ${label} hover reached the control`)
  assert.equal(colors.fg[3] ?? 1, 1, `${section}: ${label} foreground is visible`)
  assert.ok(contrast >= 4.5, `${section} ${locale} ${appearance} ${width}: ${label} hover contrast ${contrast}`)
  const file = width === 1440 || builtReview ? `gallery-${section}-${label}-${locale}-${appearance}-${width}.png` : null
  if (file) await page.screenshot({ path: resolve(out, file) })
  hovers.push({ section, locale, appearance, width, label, contrast, file })
  return colors.fg
}

async function checkSectionLayout(page, section, locale, appearance, width, touch = false, details = {}) {
  await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
  await page.evaluate(async () => {
    const images = [...document.querySelectorAll('.variant-preview img,.core-products img')]
    for (const image of images) image.loading = 'eager'
    await Promise.all(images.map(image => image.decode()))
    await document.fonts.ready
    scrollTo(0, 0)
  })
  await checkGalleryPreferences(page, locale, appearance)
  const measured = await page.evaluate(() => {
    const selector = '.portfolio-nav a,.variant-card h2,.variant-card p,.download-project h2,.download-project p,.download-project li,.download-project summary,.portfolio-links h2,.portfolio-link,.portfolio-link-label,.portfolio-link-value,.portfolio-empty a,.project-download,.portfolio-preferences button,.core-product-tile h2,.core-product-tile p,.core-product-detail-back,.core-product-detail-copy h2,.core-product-detail-copy p,.core-product-detail-copy h3,.core-product-features li,.core-product-gallery figcaption'
    const elements = [...document.querySelectorAll(selector)]
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      clippedText: elements.flatMap(element => {
        if (!element.checkVisibility()) return []
        const box = element.getBoundingClientRect(), range = document.createRange()
        range.selectNodeContents(element)
        return [...range.getClientRects()].filter(rect => rect.width > 1 && (rect.left < Math.max(0, box.left) - 1 || rect.right > Math.min(innerWidth, box.right) + 1)).map(() => element.textContent)
      }),
      clippedPreviews: [...document.querySelectorAll('.variant-preview,.core-product-tile-preview,.core-product-main-image,.core-product-screen')].filter(element => {
        const imageElement = element.querySelector('img')
        if (!element.checkVisibility() || !imageElement) return false
        const box = element.getBoundingClientRect(), image = imageElement.getBoundingClientRect()
        return getComputedStyle(imageElement).objectFit !== 'contain' || element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1 || image.left < box.left - 1 || image.right > box.right + 1 || image.top < box.top - 1 || image.bottom > box.bottom + 1
      }).map(element => element.querySelector('img').getAttribute('src')),
      controls: [...document.querySelectorAll('.portfolio-nav a,.portfolio-preferences button,.portfolio-links a,.portfolio-empty a,.project-download,.download-project summary,.core-product-tile-link,.core-product-detail-back,.core-product-screen')].map(element => ({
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
    if (section === 'core-products') {
      for (const product of coreProducts) {
        const link = page.locator(`#core-product-tile-${product.id} .core-product-tile-link`)
        await checkHover(page, link, `${product.id}-hover`, metadata)
        assert.equal(await link.locator('h2').evaluate(title => getComputedStyle(title).textDecorationLine), 'underline')
        assert.equal(await link.locator('.core-product-tile-preview').evaluate(preview => getComputedStyle(preview).outlineStyle), 'solid')
      }
    } else if (section.startsWith('core-product-')) {
      const selected = page.locator('.core-product-screen[aria-pressed="true"]')
      const activeBorder = await checkHover(page, selected, 'selected-screen-hover', metadata)
      const otherBorder = await checkHover(page, page.locator('.core-product-screen[aria-pressed="false"]').first(), 'screen-hover', metadata)
      assert.notDeepEqual(activeBorder, otherBorder, `${section}: hover differs from the selected border`)
      assert.equal(await page.locator('.core-product-screen').first().getAttribute('aria-pressed'), 'true', `${section}: hovering keeps the selection`)
    } else {
      await checkHover(page, page.locator('.portfolio-nav a[aria-current="page"]'), 'selected-hover', metadata)
      await checkHover(page, page.locator('.portfolio-nav a:not([aria-current])').first(), 'normal-hover', metadata)
      for (const card of await page.locator('.download-project').all()) {
        await checkHover(page, card.locator('.project-download'), `${await card.getAttribute('id')}-download-hover`, metadata)
      }
    }
    await page.mouse.move(0, 0)
    await page.evaluate(() => scrollTo(0, 0))
  }
  const file = touch ? `gallery-${section}-touch-${locale}-${appearance}-${width}.png`
    : section === 'mini-apps' ? `gallery-final-${locale}-${appearance}-${width}.png`
    : `gallery-${section}-${locale}-${appearance}-${width}.png`
  await page.screenshot({ path: resolve(out, file), fullPage: true })
  const record = { section, locale, appearance, width, touch, file, ...measured, ...details }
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
    await page.locator('.portfolio-nav a').first().click()
    assert.equal(new URL(page.url()).searchParams.get('section'), 'core-products')
    await checkCoreProductTiles(page, locale)
    for (const width of snapshotWidths(locale, appearance)) await checkCoreProductsAtWidth(page, locale, appearance, width)
    for (const product of coreProducts) {
      const tile = page.locator(`#core-product-tile-${product.id} .core-product-tile-link`)
      const detail = page.locator(`#${product.id}-detail`)
      const back = page.locator('.core-product-detail-back')
      const mainImage = detail.locator('.core-product-main-image img')
      const buttons = detail.locator('.core-product-screen')
      const lead = await tile.locator('img').getAttribute('src')
      await tile.press('Enter')
      await detail.waitFor()
      await checkKeyboardFocus(back, `${product.id}: keyboard entry`)
      await buttons.last().click()
      for (const lang of [locale === 'ru' ? 'en' : 'ru', locale]) {
        await page.locator('.locale-toggle').click()
        const paths = product.screenshots.map(pair => `/core-products/${product.id}/${pair[lang === 'ru' ? 0 : 1]}`)
        assert.equal(await buttons.last().getAttribute('aria-pressed'), 'true', `${product.id}: keep selected frame on language switch`)
        assert.equal(await mainImage.getAttribute('src'), paths.at(-1))
        assert.deepEqual(await buttons.locator('img').evaluateAll(images => images.map(image => image.getAttribute('src'))), paths)
        await mainImage.evaluate(image => image.decode())
      }
      await back.click()
      await tile.waitFor()
      await tile.press('Enter')
      await detail.waitFor()
      assert.equal(await buttons.first().getAttribute('aria-pressed'), 'true', `${product.id}: immediate re-entry resets selection`)
      assert.equal(await mainImage.getAttribute('src'), lead)
      await checkProductSkipLink(page)
      await page.keyboard.press('Enter')
      await tile.waitFor()
      await page.goBack()
      await page.locator('.variant-card').first().waitFor()
      assert.equal(new URL(page.url()).searchParams.has('product'), false, 'In-page Back does not reopen details on browser Back')
      await page.goForward()
      await tile.press('Enter')
      await detail.waitFor()
      assert.equal(await buttons.first().getAttribute('aria-pressed'), 'true', `${product.id}: fresh visit opens on tile image`)
      await page.goBack()
      await tile.waitFor()
      assert.ok(await tile.evaluate(element => element === document.activeElement), `${product.id}: history restores tile focus`)
      await page.goForward()
      await detail.waitFor()
      assert.equal(new URL(page.url()).searchParams.get('product'), product.id)
      assert.ok(await back.evaluate(link => link === document.activeElement), `${product.id}: Forward focuses Back`)
      assert.equal(await buttons.first().getAttribute('aria-pressed'), 'true', `${product.id}: Forward restores the lead image`)
      assert.equal(await mainImage.getAttribute('src'), lead)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await detail.waitFor()
      assert.equal(await detail.locator('h2').innerText(), product.name, `${product.id}: direct URL survives reload`)
      assert.ok((await page.title()).includes(product.name))
      assert.ok(await back.evaluate(link => link === document.activeElement), `${product.id}: reload restores Back focus`)
      await page.keyboard.press('Tab')
      await checkKeyboardFocus(buttons.first(), `${product.id}: Tab after reload`)
      await back.click()
      await tile.waitFor()
      await checkCoreProductTiles(page, locale)
      const direct = await context.newPage()
      try {
        await direct.goto(new URL('?section=core-products', origin).href)
        await direct.locator('.core-products-grid').waitFor()
        await direct.keyboard.press('Tab')
        await checkKeyboardFocus(direct.locator('.portfolio-skip-link'), 'First Tab on direct gallery entry')
        await direct.goto(new URL(await tile.getAttribute('href'), origin).href)
        const directBack = direct.locator('.core-product-detail-back')
        await directBack.waitFor()
        assert.ok(await directBack.evaluate(link => link === document.activeElement), `${product.id}: direct entry focuses Back`)
        await checkProductSkipLink(direct)
        await directBack.click()
        await direct.locator('.core-products-grid').waitFor()
        assert.equal(new URL(direct.url()).search, '?section=core-products', `${product.id}: direct entry returns to gallery`)
        await direct.goBack()
        assert.equal(new URL(direct.url()).search, '?section=core-products', `${product.id}: browser Back does not reopen the skipped product`)
      } finally { await direct.close() }
    }
    await page.locator('.portfolio-nav a').nth(1).click()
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
      assert.ok((await card.locator(`#project-${project.id}-description`).innerText()).trim(), `${project.id}: factual description`)
      assert.equal(await title.locator('a').getAttribute('href'), variantUrl(project))
      assert.equal(await title.locator('a').getAttribute('aria-describedby'), `project-${project.id}-description project-${project.id}-stack`)
      assert.equal(await card.locator(`#project-${project.id}-description`).getAttribute('id'), `project-${project.id}-description`)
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
    await links.nth(0).click()
    assert.equal(new URL(page.url()).searchParams.get('section'), 'core-products')
    await checkCoreProductTiles(page, locale)
    await links.nth(1).click()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length, 'Mini-apps remains accessible after Core Products')
    await links.nth(2).click()
    assert.equal(await page.locator('.roblox-card').count(), 5)
    assert.equal(await page.locator('.gallery-footer').count(), 0, 'Roblox section has no back-to-top footer')
    assert.equal(await page.locator('.portfolio-empty').count(), 0)
      await links.nth(4).click()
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
       await links.nth(5).click()
      assert.ok(await page.locator('#gallery-title').evaluate(element => element === document.activeElement), 'Changing to Links moves focus to the section heading')
      await checkLinks(page, locale)
     for (const width of snapshotWidths(locale, appearance)) await checkSectionLayout(page, 'links', locale, appearance, width)
      await links.nth(3).click()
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
    await links.nth(1).click()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length)
    await checkMiniAppOrder(page)
    await page.goBack()
    await checkDownloadProject(page, 'shain', locale)
    await page.goForward()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length)
    await checkMiniAppOrder(page)
    await links.nth(0).click()
    assert.equal(new URL(page.url()).searchParams.get('section'), 'core-products')
    assert.equal(await page.locator('#gallery-title').innerText(), locale === 'ru' ? 'Основные продукты' : 'Core Products')
    await checkCoreProductTiles(page, locale)
    assert.equal(await page.locator('.portfolio-nav a[aria-current="page"]').innerText(), locale === 'ru' ? 'Основные продукты' : 'Core Products')
    await page.goBack()
    assert.equal(await page.locator('.variant-card').count(), galleryProjects.length, 'Browser history returns from Core Products to Mini-apps')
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
      await touchPage.locator('.portfolio-nav a').nth(0).tap()
      await checkCoreProductTiles(touchPage, locale, true)
      await checkCoreProductsAtWidth(touchPage, locale, appearance, 320, true)
      await touchPage.locator('.portfolio-nav a').nth(1).tap()
        for (const [index, section, project] of [[3, 'bots', 'shain'], [4, 'other', 'progrev'], [5, 'links', null]]) {
          await touchPage.locator('.portfolio-nav a').nth(index).tap()
          if (section === 'links') {
            assert.ok(await touchPage.locator('#gallery-title').evaluate(element => element === document.activeElement), 'Touch navigation to Links focuses its heading')
            await checkLinks(touchPage, locale)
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
  const sections = ['mini-apps', 'bots', 'other', 'links', 'core-products', ...coreProducts.map(product => `core-product-${product.id}`)]
  for (const [renders, touch] of [[records, false], [touchRecords, true]]) {
    const expected = []
    for (const locale of ['ru', 'en']) for (const appearance of ['light', 'dark']) {
      for (const width of touch ? [320] : snapshotWidths(locale, appearance)) {
        for (const section of sections) expected.push(`${section}-${locale}-${appearance}-${width}`)
      }
    }
    const actual = renders.map(({ section, locale, appearance, width }) => `${section}-${locale}-${appearance}-${width}`)
    assert.deepEqual(actual.sort(), expected.sort(), `Each ${touch ? 'touch' : 'pointer'} layout appears exactly once`)
  }
  assert.equal(downloads.length, 32, 'All eight downloadable projects downloaded in every preference combination')
  if (reusedEvidence) await writeFile(resolve(out, 'reused-evidence.json'), JSON.stringify({ file: 'artifacts/cards-update/review.json', origin: reusedEvidence.origin, renders: reusedEvidence.records.length, reason: 'The complete card matrix already passed; this run verifies final build samples at every width, all preference combinations, hover and touch.' }, null, 2))
   await writeFile(resolve(out, 'gallery-final.json'), JSON.stringify({
     origin, projects: galleryProjects.length, records, hovers, touchRecords, downloads, errors,
      checks: [
        'Core Products: localized tiles and details, language switch with an active screenshot, natural image ratios, four edges of every main image and thumbnail, selected and unselected hover, keyboard order, direct URLs, skip navigation without history changes, Back, Forward, reload, immediate re-entry and touch return for both products',
        'agreed Mini-app order and one unified store', 'all preview bytes decoded',
        'visible names, factual descriptions and accessible links',
          'selected and normal hover contrast with screenshots', 'six navigation sections including Core Products and Links',
       'four Telegram bots and four Other projects with exact RU/EN copy',
       'all eight ZIP downloads, fixed allowlists, manifest hashes and current source bytes',
        'RU/EN and light/dark at 320/390/768/1440 for Mini-apps, bots, Other projects and Links',
       '320px touch emulation and all disclosure taps',
       'Enter/Space disclosure controls, preserved locale/theme state including Telegram Subscription Bot',
       'reload persistence', 'history', 'no name form', 'no decorative count or arrows',
     ],
     limitations: ['Screenshots use local UI fixtures. English Saint Hours captures are translated for the portfolio; its app UI is Russian.', 'Browser touch emulation does not verify a physical Telegram WebView.'],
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
