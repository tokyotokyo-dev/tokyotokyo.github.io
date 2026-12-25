import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { variants, variantUrl, galleryProjects } from '../mini-apps/variants.mjs'
import { checkExperiences, checkExperienceWorkflows } from './verify-experiences.mjs'
import { checkStoreShowcase } from './verify-store.mjs'
import { checkMiniAppOrder, checkDownloadProject, checkProjectArchive, checkLinks } from './gallery-contract.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { chromium } = requireBase('playwright')
const sharp = requireBase('sharp')
const arg = name => { const index = process.argv.indexOf(name); return index < 0 ? undefined : process.argv[index + 1] }
const origin = arg('--url') ?? 'http://127.0.0.1:4180'
const capturePreviews = process.argv.includes('--previews')
const out = resolve(root, 'artifacts/review')
await mkdir(out, { recursive: true })
if (capturePreviews) await mkdir(resolve(root, 'public/previews'), { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = []
const failures = []
const stores = variants.filter(variant => variant.kind !== 'experience')
const settings = {
  name: 'Backend Store', tagline: '', heroTitle: '', heroDescription: '', heroButtonText: '', announcement: '',
  categories: ['Зимняя', 'Летняя'], catalogAllLabel: 'Вся обувь', categoryUnits: {}, pickupAddress: '', pickupHours: '',
  welcomeMessage: '', loyaltyProgram: { enabled: false, levels: [] }, faqItems: [], returnPolicyText: 'Условия не указаны.',
  supportContacts: [], supportTelegram: '', supportPhone: '',
}

async function checkVariant(variant) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await context.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"",platform:"unknown"}};' }))
  await context.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill(path === '/api/settings' ? { json: { settings } }
      : path === '/api/catalog' ? { json: { products: [] } }
      : { status: 401, json: { error: 'Откройте магазин в Telegram.' } })
  })
  try {
    await page.goto(`${origin}${variantUrl(variant)}`, { waitUntil: 'networkidle' })
    await page.locator('.product-card').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('.brand-name').textContent(), 'Your name')
    assert.equal(await page.locator('.brand img, .brand svg').count(), 0)
    assert.equal(await page.locator('.product-card').count(), 8)
    assert.equal(await page.locator('.product-grid img').count(), 0)
    assert.equal(await page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('button').count(), 4)
    const widths = []
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
      await page.evaluate(() => document.fonts.ready)
      const geometry = await page.evaluate(() => {
        const brand = document.querySelector('.brand').getBoundingClientRect()
        const shell = document.querySelector('.app-header').getBoundingClientRect()
        const delivery = document.querySelector('.delivery-shortcut').getBoundingClientRect()
        const support = document.querySelector('.header-actions .icon-button').getBoundingClientRect()
        const categories = document.querySelector('.categories').getBoundingClientRect()
        const style = getComputedStyle(document.documentElement)
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          brandOffset: Math.abs((brand.left + brand.width / 2) - (shell.left + shell.width / 2)),
          categoriesOffset: Math.abs((categories.left + categories.width / 2) - (shell.left + shell.width / 2)),
          overlap: delivery.right > brand.left + 1 || brand.right > support.left + 1,
          font: getComputedStyle(document.body).fontFamily,
          ground: style.getPropertyValue('--ground').trim(),
          firstCard: document.querySelector('.product-card').getBoundingClientRect().toJSON(),
          grid: getComputedStyle(document.querySelector('.product-grid')).gridTemplateColumns,
          categoryClipping: [...document.querySelectorAll('.categories button')].filter(button => {
            const box = button.getBoundingClientRect()
            const inset = Math.min(8, box.width / 4)
            return [box.left + inset, box.right - inset].some(x => {
              const hit = document.elementFromPoint(x, box.top + 5)
              return !hit || !button.contains(hit)
            })
          }).map(button => button.textContent),
          placeholderCollisions: [...document.querySelectorAll('.product-card')].flatMap(card => {
            const contents = [...card.querySelectorAll('.product-placeholder > svg, .product-placeholder > span:not(.sr-only)')]
            const overlays = [...card.querySelectorAll('.favorite-button, .product-tag')]
            return contents.flatMap(content => overlays.filter(overlay => {
              const a = content.getBoundingClientRect(), b = overlay.getBoundingClientRect()
              return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
            }).map(overlay => `${content.textContent || 'placeholder icon'} / ${overlay.getAttribute('aria-label') || overlay.textContent}`))
          }),
          navTextOutsideTarget: [...document.querySelectorAll('.bottom-dock > button')].flatMap(button => {
            const target = button.getBoundingClientRect()
            const label = button.querySelector('.dock-label')
            const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
            const outside = []
            while (walker.nextNode()) {
              const range = document.createRange()
              range.selectNodeContents(walker.currentNode)
              for (const rect of range.getClientRects()) if (rect.width > 1 && (rect.left < target.left - 1 || rect.right > target.right + 1 || rect.top < target.top - 1 || rect.bottom > target.bottom + 1)) outside.push(walker.currentNode.textContent)
            }
            return outside
          }),
        }
      })
      assert.ok(geometry.overflow <= 1, `${variant.id} ${width}px: overflow ${geometry.overflow}`)
      assert.ok(geometry.brandOffset <= 1, `${variant.id} ${width}px: off-center brand ${geometry.brandOffset}`)
      assert.ok(geometry.categoriesOffset <= 1, `${variant.id} ${width}px: off-center categories ${geometry.categoriesOffset}`)
      assert.ok(!geometry.overlap, `${variant.id} ${width}px: header overlaps`)
      assert.deepEqual(geometry.categoryClipping, [], `${variant.id} ${width}px: category edges clipped`)
      assert.deepEqual(geometry.placeholderCollisions, [], `${variant.id} ${width}px: content overlaps controls or tags`)
      assert.deepEqual(geometry.navTextOutsideTarget, [], `${variant.id} ${width}px: navigation text outside its button`)
      assert.match(geometry.font, /Manrope/)
      await page.screenshot({ path: resolve(out, `${variant.id}-${width}.png`) })
      if (width === 390 && capturePreviews) {
        await page.screenshot({ path: resolve(root, `public/previews/${variant.id}.webp`), type: 'webp' })
      }
      widths.push({ width, ...geometry })
    }
    await page.setViewportSize({ width: 390, height: 844 })
    const categories = page.getByRole('navigation', { name: 'Категории каталога' })
    await categories.getByRole('button', { name: 'Летняя', exact: true }).click()
    assert.equal(await page.locator('.product-card').count(), 4)
    await categories.getByRole('button', { name: 'Вся обувь', exact: true }).click()
    await page.getByRole('searchbox', { name: 'Поиск по каталогу' }).fill('лоферы')
    assert.equal(await page.locator('.product-card').count(), 1)
    await page.getByRole('button', { name: 'В избранное: Лоферы Classic' }).click()
    await page.getByRole('button', { name: 'Избранное · 1', exact: true }).click()
    assert.equal(await page.locator('.product-card').count(), 1)
    await page.getByRole('button', { name: 'В каталог', exact: true }).click()
    await page.getByRole('button', { name: 'Очистить поиск', exact: true }).click()
    await page.getByRole('button', { name: 'Фильтры', exact: true }).click()
    await page.getByRole('dialog').getByText('Только новинки', { exact: true }).click()
    await page.getByRole('button', { name: 'Показать товары', exact: true }).click()
    assert.equal(await page.locator('.product-card').count(), 2)
    await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click()
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await page.getByRole('button', { name: /^Открыть Ботинки Arctic/ }).first().click()
      const sheetBounds = await page.getByRole('dialog').boundingBox()
      assert.ok(sheetBounds && Math.abs(sheetBounds.x) <= 1 && Math.abs(sheetBounds.width - width) <= 1, `${variant.id} ${width}px: mobile product sheet leaves a gap`)
      await page.screenshot({ path: resolve(out, `${variant.id}-product-${width}.png`) })
      await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click()
    }
    await page.getByRole('button', { name: /^Открыть Ботинки Arctic/ }).first().click()
    let dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Размер 40', exact: true }).click()
    await dialog.getByRole('button', { name: 'Добавить в корзину', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    const nav = page.getByRole('navigation', { name: 'Основная навигация' })
    await nav.getByRole('button', { name: 'Корзина', exact: true }).click()
    assert.match(await page.locator('.cart-total').innerText(), /8\s*990/)
    await page.getByRole('button', { name: 'Увеличить количество: Ботинки Arctic' }).click()
    assert.match(await page.locator('.cart-total').innerText(), /17\s*980/)
    await page.screenshot({ path: resolve(out, `${variant.id}-cart.png`) })
    await page.reload({ waitUntil: 'networkidle' })
    assert.match(await page.locator('.cart-total').innerText(), /17\s*980/)
    await page.getByRole('button', { name: 'Оформить заказ', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('heading', { name: 'Контакты', exact: true }).waitFor()
    await page.screenshot({ path: resolve(out, `${variant.id}-checkout.png`) })
    await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await nav.getByRole('button', { name: 'Связь и частые вопросы', exact: true }).click()
    await page.getByRole('heading', { name: /Чат с магазином/ }).waitFor()
    await page.screenshot({ path: resolve(out, `${variant.id}-support.png`) })
    await nav.getByRole('button', { name: 'Профиль', exact: true }).click()
    await page.getByText('Мои заказы', { exact: true }).waitFor()
    await page.screenshot({ path: resolve(out, `${variant.id}-profile.png`) })
    await page.getByRole('button', { name: 'О магазине', exact: true }).click()
    await page.getByRole('dialog').getByRole('heading', { name: 'Your name', exact: true }).waitFor()
    assert.ok(!(await page.locator('body').innerText()).includes('Bestik'))
    await page.goto(`${origin}${variantUrl(variant, false)}`, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'В каталоге пока нет товаров', exact: true }).waitFor()
    assert.equal(await page.locator('.brand-name').textContent(), 'Your name')
    assert.equal(await page.locator('.product-card').count(), 0)
    assert.deepEqual(errors, [])
    results.push({ variant: variant.id, widths, interactions: 'categories, search, favorites, filters, product size, cart, quantity, reload, checkout, support, profile, about, empty API catalogue' })
    console.log(`PASS ${variant.name}: 4 widths, customer flow, empty API catalogue`)
  } catch (error) {
    failures.push({ variant: variant.id, message: error.stack })
    await page.screenshot({ path: resolve(out, `${variant.id}-failure.png`) }).catch(() => {})
    console.error(`FAIL ${variant.name}: ${error.message}`)
  } finally { await context.close() }
}

try {
  const queue = [...stores]
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await checkVariant(queue.shift()) }))
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: false, reducedMotion: 'reduce' })
  await desktop.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"",platform:"unknown"}};' }))
  const hoverPage = await desktop.newPage()
  for (const variant of stores) {
    try {
      await hoverPage.goto(`${origin}${variantUrl(variant)}`, { waitUntil: 'networkidle' })
      const card = hoverPage.locator('.product-card').first()
      const add = card.locator('.add-button')
      await add.hover()
      const contrast = element => {
        const style = getComputedStyle(element)
        const luminance = css => {
          const channels = css.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => {
            const value = n / 255
            return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4
          })
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
        }
        const a = luminance(style.color), b = luminance(style.backgroundColor)
        return { ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), color: style.color, background: style.backgroundColor }
      }
      const addColors = await add.evaluate(contrast)
      assert.ok(addColors.ratio >= 3, `${variant.id} add hover contrast ${JSON.stringify(addColors)}`)
      const favorite = card.locator('.favorite-button')
      if (await favorite.getAttribute('aria-pressed') !== 'true') await favorite.click()
      await favorite.hover()
      const favoriteColors = await favorite.evaluate(contrast)
      assert.ok(favoriteColors.ratio >= 3, `${variant.id} selected favorite hover contrast ${JSON.stringify(favoriteColors)}`)
      console.log(`PASS ${variant.name}: icon hover contrast`)
    } catch (error) { failures.push({ variant: variant.id, message: error.stack }); console.error(`FAIL hover ${variant.name}: ${error.message}`) }
  }
  await desktop.close()
  await checkExperiences({ browser, origin, root, out, capturePreviews, results, failures })
  await checkStoreShowcase({ browser, origin, root, out, capturePreviews })
  const gallery = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const galleryErrors = []
  gallery.on('pageerror', error => galleryErrors.push(error.message))
  await gallery.goto(origin, { waitUntil: 'networkidle' })
  for (const [folder, id] of [['11-core', 'core'], ['12-sand', 'sand'], ['18-drive', 'drive']]) {
    assert.equal(existsSync(resolve(root, `dist/gallery/mini-apps/${folder}/index.html`)), false, `${folder}: removed from the published build`)
    for (const locale of ['en', 'ru']) for (const appearance of ['dark', 'light']) {
      assert.equal(existsSync(resolve(root, `dist/gallery/previews/${locale}/${appearance}/${id}.webp`)), false, `${folder}: removed gallery preview`)
    }
  }
  assert.equal(await gallery.locator('.variant-card').count(), galleryProjects.length)
  assert.equal(await gallery.locator('.gallery-heading svg').count(), 0)
  assert.equal(await gallery.locator('h1').innerText(), 'Мини-приложения')
  assert.equal(await gallery.locator('.variant-preview').count(), galleryProjects.length)
  for (const project of galleryProjects) {
    const cardLink = `.variant-project[href^="/mini-apps/${project.folder}/"]`
    const card = gallery.locator('.variant-card').filter({ has: gallery.locator(cardLink) })
    assert.equal(await card.count(), 1, `${project.id}: one gallery card`)
    assert.ok((await card.locator('h2').innerText()).trim(), `${project.id}: visible project name`)
    assert.ok((await card.locator(`#project-${project.id}-description`).innerText()).trim(), `${project.id}: factual project description`)
    assert.ok((await card.locator(`#project-${project.id}-stack`).innerText()).trim(), `${project.id}: factual technology stack`)
    assert.equal(await card.locator('h2 a').getAttribute('href'), variantUrl(project))
  }
  assert.equal(await gallery.locator('input, select, iframe:not(.portfolio-cross-background)').count(), 0, 'Store settings moved out of the gallery')
  assert.equal(await gallery.locator('.portfolio-cross-background').count(), 1, 'Gallery has one decorative cross background')
  await checkMiniAppOrder(gallery)
   assert.deepEqual(await gallery.getByRole('navigation', { name: 'Разделы портфолио' }).getByRole('link').allTextContents(), ['Основные продукты', 'Мини-приложения', 'Скрипты Roblox', 'Telegram-боты', 'Другие проекты', 'Ссылки'])
  assert.ok(!(await gallery.locator('body').innerText()).includes('Десять характеров'))
  for (const image of await gallery.locator('.variant-preview img').all()) {
    await image.scrollIntoViewIfNeeded()
    const dimensions = await image.evaluate(async element => {
      await element.decode()
      return { width: element.naturalWidth, height: element.naturalHeight }
    })
    assert.deepEqual(dimensions, { width: 960, height: 720 }, `Gallery preview: ${await image.getAttribute('src')}`)
  }
  await gallery.evaluate(() => scrollTo(0, 0))
  for (const width of [320, 390, 768, 1440]) {
    await gallery.setViewportSize({ width, height: 1000 })
    const overflow = await gallery.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 1, `Gallery ${width}: overflow`)
    const headingLines = await gallery.locator('h1').evaluate(element => element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight))
    assert.ok(headingLines < 1.1, `Gallery ${width}: title wraps`)
    const clipped = await gallery.locator('.variant-preview').evaluateAll(elements => elements.filter(element => element.scrollHeight > element.clientHeight + 1).length)
    assert.equal(clipped, 0, `Gallery ${width}: preview crops the bottom navigation`)
    await gallery.screenshot({ path: resolve(out, `gallery-${width}.png`), fullPage: true })
  }
  assert.equal(await gallery.locator('a[href*="name="]').count(), 0, 'Gallery links do not carry an editable store name')
  await gallery.getByRole('navigation', { name: 'Разделы портфолио' }).getByRole('link', { name: 'Скрипты Roblox', exact: true }).click()
  assert.equal(await gallery.locator('.roblox-card').count(), 5)
  assert.deepEqual(await gallery.locator('.roblox-card .project-stack').allTextContents(), Array(5).fill('Стек: Luau (Roblox)'))
  assert.equal(await gallery.locator('.gallery-footer').count(), 0, 'Roblox section has no back-to-top footer')
  assert.deepEqual(await gallery.locator('.roblox-card h2').allTextContents(), ['Murder Mystery 2', 'Rivals', 'Anime Adventures', 'Ro-Ghoul', 'Toilet Tower Defense'])
  for (const label of ['Telegram-боты', 'Другие проекты']) {
    await gallery.getByRole('navigation', { name: 'Разделы портфолио' }).getByRole('link', { name: label, exact: true }).click()
    await gallery.getByRole('heading', { name: label, exact: true }).waitFor()
    assert.equal(await gallery.locator('h1').innerText(), label)
    assert.equal(await gallery.locator('.variant-card').count(), 0)
      const projects = label === 'Другие проекты' ? ['progrev', 'kwork-parser', 'youtube-parser', 'autojointg'] : ['shain', 'video-downloader', 'telegram-shop-prototype', 'telegram-subscription-bot']
    for (const project of projects) {
      await checkDownloadProject(gallery, project, 'ru')
      await checkProjectArchive(gallery, project, root)
    }
    await gallery.reload({ waitUntil: 'networkidle' })
    assert.equal(await gallery.locator('h1').innerText(), label)
    for (const project of projects) await checkDownloadProject(gallery, project, 'ru')
  }
   const sectionNav = gallery.locator('.portfolio-nav')
     await sectionNav.getByRole('link', { name: 'Основные продукты', exact: true }).click()
     assert.equal(await gallery.locator('h1').innerText(), 'Основные продукты')
     assert.deepEqual(await gallery.locator('.core-product-tile h2').allTextContents(), ['Saint Quests', 'Saint Hours'])
      await gallery.locator('#core-product-tile-saint-quests .core-product-tile-link').click()
      assert.equal(new URL(gallery.url()).searchParams.get('product'), 'saint-quests')
      assert.match(await gallery.locator('#saint-quests-detail-image').getAttribute('src'), /run-dark-ru\.webp$/)
      assert.match(await gallery.locator('#saint-quests-detail-description').innerText(), /сценарии для квестов Discord/)
      assert.match(await gallery.locator('#saint-quests-detail .core-product-limit').innerText(), /Сценарный движок.*HTTP- или SOCKS5-прокси.*safeStorage/)
     await gallery.locator('.core-product-detail-back').click()
     await gallery.locator('.core-products-grid').waitFor()
     assert.equal(await gallery.locator('.core-product-tile').count(), 2, 'Saint Quests back link returns to Core Products tiles')
     await sectionNav.getByRole('link', { name: 'Мини-приложения', exact: true }).click()
     assert.equal(await gallery.locator('.variant-card').count(), galleryProjects.length, 'Mini-apps remains accessible after Core Products')
     await sectionNav.getByRole('link', { name: 'Основные продукты', exact: true }).click()
     await gallery.locator('.locale-toggle').click()
     assert.equal(await gallery.locator('h1').innerText(), 'Core Products')
      await gallery.locator('#core-product-tile-saint-quests .core-product-tile-link').click()
      assert.match(await gallery.locator('#saint-quests-detail-description').innerText(), /OS-level encryption \(safeStorage\)/)
      assert.match(await gallery.locator('#saint-quests-detail-description').innerText(), /SOCKS5\/HTTP proxy routing/)
      assert.match(await gallery.locator('#saint-quests-detail-image').getAttribute('src'), /run-dark-en\.webp$/)
     await gallery.locator('.core-product-detail-back').click()
     await gallery.locator('.core-products-grid').waitFor()
     assert.equal(await gallery.locator('.core-product-tile').count(), 2)
     await gallery.locator('.locale-toggle').click()
    await sectionNav.getByRole('link', { name: 'Другие проекты', exact: true }).click()
  await gallery.locator('.locale-toggle').click()
  assert.equal(await gallery.locator('html').getAttribute('lang'), 'en')
  assert.equal(await gallery.locator('#youtube-parser-title').innerText(), 'YouTube Channel Parser')
  assert.equal(await gallery.locator('#autojointg-title').innerText(), 'Autojointg')
  await sectionNav.getByRole('link', { name: 'Telegram bots', exact: true }).click()
  assert.equal(await gallery.locator('#telegram-shop-prototype-title').innerText(), 'Telegram Shop Prototype')
  await gallery.locator('.locale-toggle').click()
  assert.equal(await gallery.locator('html').getAttribute('lang'), 'ru')
  await gallery.getByRole('navigation', { name: 'Разделы портфолио' }).getByRole('link', { name: 'Ссылки', exact: true }).click()
  await gallery.locator('#links').waitFor()
  await checkLinks(gallery, 'ru')
   assert.equal(await gallery.locator('.variant-card,.roblox-card,.download-project,.portfolio-empty,.core-product-tile,.core-product-detail').count(), 0)
   await gallery.getByRole('navigation', { name: 'Разделы портфолио' }).getByRole('link', { name: 'Мини-приложения', exact: true }).click()
  await gallery.locator('.variant-card').first().waitFor()
  await checkMiniAppOrder(gallery)
  assert.equal(await gallery.locator('.variant-card').count(), galleryProjects.length)
  await gallery.goBack({ waitUntil: 'networkidle' })
  await gallery.locator('#links').waitFor()
  await checkLinks(gallery, 'ru')
  await gallery.goForward({ waitUntil: 'networkidle' })
  await gallery.locator('.variant-card').first().waitFor()
  await checkMiniAppOrder(gallery)
  if (capturePreviews) {
    const tiles = await Promise.all(galleryProjects.map(async (v, i) => ({ input: await sharp(resolve(root, `public/previews/${v.id}.webp`)).resize(234, 506).png().toBuffer(), left: (i % 5) * 234, top: Math.floor(i / 5) * 506 })))
    await sharp({ create: { width: 1170, height: Math.ceil(galleryProjects.length / 5) * 506, channels: 3, background: '#111214' } }).composite(tiles).png().toFile(resolve(out, 'all-mobile.png'))
  }
  assert.deepEqual(galleryErrors, [], 'No gallery runtime errors during section changes, downloads or history')
  await gallery.close()
  if (!process.argv.includes('--render-only')) await checkExperienceWorkflows({ origin, root, out, failures })
  await writeFile(resolve(out, 'results.json'), JSON.stringify({ origin, results, failures }, null, 2))
  console.log(`${results.length}/${variants.length} underlying demos passed responsive checks; ${galleryProjects.length} gallery entries and unified store checked.`)
  if (failures.length) process.exitCode = 1
} finally { await browser.close() }
