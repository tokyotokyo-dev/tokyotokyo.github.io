import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('playwright'), origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4180'
const out = resolve(root, 'artifacts/preferences')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })
await context.addInitScript(() => { localStorage.setItem('portfolio:locale', 'en'); localStorage.setItem('portfolio:appearance', 'light') })
const page = await context.newPage(), records = [], errors = [], preservedValues = []
page.on('pageerror', error => errors.push(error.message))
function strings(preservedValues = []) {
  const untranslated = value => /[а-яё]/i.test(preservedValues.reduce((text, stored) => text.replaceAll(stored, ''), value))
  const found = new Set(), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const element = walker.currentNode.parentElement, value = walker.currentNode.textContent.trim()
    if (!untranslated(value) || !element || element.closest('[data-localize="false"],script,style')) continue
    const range = document.createRange(); range.selectNode(walker.currentNode)
    if (range.getBoundingClientRect().width > 0 && getComputedStyle(element).visibility !== 'hidden') found.add(value)
  }
  for (const element of document.querySelectorAll('button,input,select,textarea,a')) if (element.getBoundingClientRect().width > 0 && !element.closest('[data-localize="false"]')) {
    for (const attribute of ['aria-label', 'placeholder', 'title']) {
      const value = element.getAttribute(attribute) || ''
      if (untranslated(value) && !/^(Move “.+” (up|down)|Delete category “.+”)$/.test(value)) found.add(value)
    }
  }
  return [...found]
}
const frame = () => page.frames().find(item => item.url().includes('/store/view/'))
const scan = async section => {
  const inner = await frame().evaluate(strings, preservedValues), outer = await page.evaluate(strings, preservedValues)
  records.push({ section, inner, outer })
}
try {
  await page.goto(`${origin}/mini-apps/store/?style=graphite`, { waitUntil: 'networkidle' })
  const shop = page.frameLocator('iframe')
  await shop.locator('.admin-state').waitFor()
  assert.equal(await page.locator('.appearance-toggle').count(), 0)
  assert.equal(await page.locator('html').getAttribute('data-appearance'), null)
  assert.equal(await shop.locator('html').getAttribute('data-appearance'), null)
  await scan('products-empty')
  for (const index of [1, 2, 3, 4, 0]) {
    await shop.locator('.admin-sections button').nth(index).click()
    await frame().evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await scan(`section-${index}`)
  }
  await shop.locator('.admin-toolbar-actions .admin-button-primary').click()
  await shop.locator('input[name="name"]').fill('Песок')
  const timeOrigin = await frame().evaluate(() => performance.timeOrigin)
  await scan('product-editor')
  await page.locator('.locale-toggle').click()
  await shop.locator('html[lang="ru"]').waitFor()
  await page.locator('.locale-toggle').click()
  await shop.locator('html[lang="en"]').waitFor()
  assert.equal(await shop.locator('input[name="name"]').inputValue(), 'Песок')
  assert.equal(await frame().evaluate(() => performance.timeOrigin), timeOrigin)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1)
    assert.ok(await frame().evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1)
    await page.screenshot({ path: resolve(out, `store-en-editor-${width}.png`) })
  }
  await shop.locator('input[name="price"]').fill('1990')
  await shop.locator('input[name="sizes"]').fill('40, 41')
  await shop.locator('input[id$="-subtitle"]').fill('Назад')
  await shop.locator('textarea[id$="-description"]').fill('Пауза')
  await shop.locator('textarea[id$="-composition"]').fill('Стена')
  await shop.locator('input[id$="-tag"]').fill('Оригинал')
  await shop.locator('.admin-color-name input').first().fill('Вода')
  preservedValues.push('Песок', 'Назад', 'Пауза', 'Стена', 'Оригинал', 'Вода', 'Магазин')
  await shop.locator('button[type="submit"]').filter({ hasText: 'Save product' }).click()
  await shop.locator('.admin-product-info h3').filter({ hasText: /^Песок$/ }).waitFor()
  await scan('products-saved')
  await page.locator('.store-options summary').click()
  await page.locator('#preview-name').fill('Магазин')
  await page.locator('.store-name button[type="submit"]').click()
  await shop.locator('.brand-name').filter({ hasText: /^Магазин$/ }).waitFor()
  await page.locator('.store-preview-info button').nth(1).click()
  await shop.locator('.product-card').waitFor()
  assert.equal(await shop.locator('.product-name').textContent(), 'Песок')
  assert.equal(await shop.locator('.product-card p').textContent(), 'Назад')
  assert.equal(await shop.locator('.product-tag').textContent(), 'Оригинал')
  await scan('customer-catalog')
  await shop.locator('.product-name').click()
  await shop.locator('.product-detail').waitFor()
  assert.equal(await shop.locator('.product-detail h2').textContent(), 'Песок')
  assert.equal(await shop.locator('.detail-description').textContent(), 'Пауза')
  assert.equal(await shop.locator('.choice-group legend > span').textContent(), 'Вода')
  assert.equal(await shop.locator('.product-accordion p').first().textContent(), 'Стена')
  await scan('customer-product')
  await shop.locator('.size-options button').first().click()
  await shop.locator('.detail-add').click()
  await shop.locator('.product-detail').waitFor({ state: 'detached' })
  for (const index of [1, 2, 3]) {
    await shop.locator('.bottom-dock > button').nth(index).click()
    await frame().evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await scan(`customer-${index}`)
    if (index === 1) assert.equal(await shop.locator('.cart-item .product-name').textContent(), 'Песок')
  }
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'store-language.json'), JSON.stringify({ origin, records, errors }, null, 2))
  const missing = records.filter(record => record.inner.length || record.outer.length)
  console.log(JSON.stringify(missing, null, 2))
  if (missing.length) process.exitCode = 1
  else console.log('PASS store localization: admin sections, product draft, customer tabs, persistence and four widths')
} finally { await context.close(); await browser.close() }
