import assert from 'node:assert/strict'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { storeVariants } from '../mini-apps/variants.mjs'

export async function checkStoreShowcase({ browser, origin, root, out, capturePreviews = false }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' })
  const page = await context.newPage(), errors = [], apiRequests = [], captures = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url()) })
  const shop = page.frameLocator('.store-live iframe')
  const liveFrame = () => page.frames().find(frame => frame.url().includes('/store/view/'))
  const showOptions = async () => {
    if (!await page.locator('.store-options').evaluate(element => element.open)) await page.locator('.store-options summary').click()
  }
  const theme = async id => {
    await showOptions()
    await page.getByLabel('Дизайн', { exact: true }).selectOption(id)
    await liveFrame().waitForFunction(value => document.documentElement.dataset.style === value, id)
    await page.locator('.store-options summary').click()
  }
  try {
    await page.goto(`${origin}/mini-apps/store/`, { waitUntil: 'networkidle' })
    await shop.getByRole('heading', { name: 'Пока нет товаров', exact: true }).waitFor()
    assert.equal(await page.locator('iframe').count(), 1)
    assert.equal(await page.locator('#store-style option').count(), 10)
    const timeOrigin = await liveFrame().evaluate(() => performance.timeOrigin)
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.portfolio-skip-link').evaluate(element => element === document.activeElement))
    await page.keyboard.press('Enter')
    assert.ok(await page.locator('#store-live').evaluate(element => element === document.activeElement))
    assert.equal(await page.locator('.store-options').evaluate(element => element.open), false)
    await page.locator('.store-options summary').focus()
    await page.keyboard.press('Enter')
    assert.ok(await page.getByLabel('Название магазина', { exact: true }).isVisible())
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.store-options').evaluate(element => element.open), false)
    assert.ok(await page.locator('.store-options summary').evaluate(element => element === document.activeElement))
    assert.equal(await liveFrame().evaluate(() => performance.timeOrigin), timeOrigin)
    const nav = shop.getByRole('navigation', { name: 'Разделы управления' })
    for (const variant of storeVariants) {
      await theme(variant.id)
      assert.equal(await liveFrame().evaluate(() => performance.timeOrigin), timeOrigin, 'Theme must not reload the shop')
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
        await liveFrame().evaluate(async () => { scrollTo(0, 0); await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) })
        const outer = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          outside: [...document.querySelectorAll('.store-toolbar a, .store-toolbar input, .store-toolbar select, .store-toolbar button, .store-toolbar summary')].filter(element => element.getClientRects().length).filter(element => { const rect = element.getBoundingClientRect(); return rect.left < 0 || rect.right > innerWidth + 1 || rect.height < 44 }).map(element => element.textContent || element.getAttribute('id')),
          bottom: document.querySelector('iframe').getBoundingClientRect().bottom, height: innerHeight,
          ground: getComputedStyle(document.documentElement).getPropertyValue('--portfolio-ground').trim(),
        }))
        assert.ok(outer.overflow <= 1)
        assert.deepEqual(outer.outside, [], `${variant.id} ${width}: toolbar targets`)
        assert.ok(outer.bottom <= outer.height + 1)
        const geometry = await liveFrame().evaluate(() => {
          const dock = document.querySelector('.bottom-dock').getBoundingClientRect()
          return { overflow: document.documentElement.scrollWidth - innerWidth, dock: { left: dock.left, right: dock.right, bottom: dock.bottom }, width: innerWidth, height: innerHeight, panel: getComputedStyle(document.querySelector('.admin-panel')).backgroundColor, ground: getComputedStyle(document.documentElement).getPropertyValue('--ground').trim() }
        })
        assert.ok(geometry.overflow <= 1, `${variant.id} ${width}: inner overflow`)
        assert.ok(geometry.dock.left >= 0 && geometry.dock.right <= geometry.width + 1 && geometry.dock.bottom <= geometry.height + 1)
        assert.equal(geometry.panel, 'rgba(0, 0, 0, 0)', 'Admin page must share the shop background')
        assert.equal(outer.ground, geometry.ground, 'Toolbar background must follow selected shop design')
        const file = `store-${variant.id}-${width}.png`
        await page.screenshot({ path: resolve(out, file) })
        if (variant.id === 'graphite') {
          await showOptions()
          const options = await page.locator('.store-settings').evaluate(element => {
            const box = element.getBoundingClientRect()
            return { left: box.left, right: box.right, bottom: box.bottom, width: innerWidth, height: innerHeight, clipped: [...element.querySelectorAll('input,select,button')].filter(control => { const r = control.getBoundingClientRect(); return r.left < box.left || r.right > box.right || r.height < 44 }).map(control => control.id || control.textContent) }
          })
          assert.ok(options.left >= 0 && options.right <= options.width && options.bottom <= options.height, 'Open settings fit the viewport')
          assert.deepEqual(options.clipped, [], 'Open settings keep complete touch targets')
          await page.screenshot({ path: resolve(out, `store-settings-${width}.png`) })
          await page.keyboard.press('Escape')
        }
        if (variant.id === 'graphite' && width === 390 && capturePreviews) await page.screenshot({ path: resolve(root, 'public/previews/store.webp'), type: 'webp' })
        captures.push({ style: variant.id, width, file, geometry })
      }
      for (const label of ['Заказы', 'Коды', 'Настройки магазина', 'Администраторы', 'Товары']) {
        await nav.getByRole('button', { name: label, exact: true }).click()
        if (label === 'Настройки магазина') await shop.getByRole('button', { name: 'Сохранить настройки', exact: true }).waitFor()
        else if (label === 'Товары') await shop.getByRole('heading', { name: 'Пока нет товаров', exact: true }).waitFor()
        else if (label === 'Коды') await shop.getByText('Пока нет кодов', { exact: true }).waitFor()
        else if (label === 'Заказы') await shop.getByText('Нет заказов', { exact: true }).waitFor()
        else await shop.getByLabel('Telegram ID', { exact: true }).waitFor()
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await shop.getByRole('button', { name: 'Добавить товар', exact: true }).first().click()
    await shop.locator('input[name="name"]').fill('Товар для проверки')
    await shop.locator('input[name="price"]').fill('1990')
    await shop.locator('input[name="sizes"]').fill('40, 41')
    await shop.getByLabel('Название цвета 1', { exact: true }).fill('Чёрный')
    const sharp = createRequire(resolve(root, 'base/package.json'))('sharp')
    const fixture = await sharp({ create: { width: 12, height: 16, channels: 3, background: '#626d77' } }).png().toBuffer()
    await shop.locator('input[type="file"]').setInputFiles({ name: 'qa-photo.png', mimeType: 'image/png', buffer: fixture })
    await theme('frost')
    assert.equal(await shop.locator('input[name="name"]').inputValue(), 'Товар для проверки', 'Unsaved form survives theme change')
    await shop.getByRole('button', { name: 'Сохранить товар', exact: true }).click()
    await shop.getByRole('heading', { name: 'Товар для проверки', exact: true }).waitFor()
    await shop.locator('.admin-product-image img').waitFor()
    assert.match(await shop.locator('.admin-product-image img').getAttribute('src'), /^data:image\/webp;base64,/)
    await shop.getByRole('button', { name: 'Редактировать «Товар для проверки»', exact: true }).click()
    await shop.locator('input[name="price"]').fill('2490')
    await shop.getByRole('button', { name: 'Сохранить товар', exact: true }).click()
    await shop.locator('.admin-product-price').filter({ hasText: /2\s*490/ }).waitFor()
    await nav.getByRole('button', { name: 'Настройки магазина', exact: true }).click()
    await shop.getByLabel(/Название общей вкладки/).fill('Все товары')
    await shop.getByRole('button', { name: 'Сохранить настройки', exact: true }).click()
    await shop.getByText('Настройки магазина сохранены.', { exact: true }).waitFor()
    await nav.getByRole('button', { name: 'Коды', exact: true }).click()
    await shop.getByRole('button', { name: 'Добавить код', exact: true }).click()
    await shop.locator('input[name="code"]').fill('LOCALQA')
    await shop.locator('input[name="percent"]').fill('15')
    await shop.locator('input[name="maxUses"]').fill('20')
    await shop.getByRole('button', { name: 'Сохранить код', exact: true }).click()
    await shop.getByRole('heading', { name: 'LOCALQA', exact: true }).waitFor()
    await nav.getByRole('button', { name: 'Администраторы', exact: true }).click()
    await shop.getByLabel('Telegram ID', { exact: true }).fill('123456789')
    await shop.getByRole('button', { name: 'Добавить администратора', exact: true }).click()
    await shop.getByText('Администратор 123456789 добавлен.', { exact: true }).waitFor()
    await showOptions()
    await page.getByLabel('Название магазина', { exact: true }).fill('Длинное название магазина для просмотра')
    await page.getByRole('button', { name: 'Применить', exact: true }).click()
    await shop.locator('.brand-name').filter({ hasText: 'Длинное название магазина для просмотра' }).waitFor()
    await page.getByRole('button', { name: 'Покупатель', exact: true }).click()
    await shop.locator('.product-card').first().waitFor()
    const buyerOrigin = await liveFrame().evaluate(() => performance.timeOrigin)
    const buyerNav = shop.getByRole('navigation', { name: 'Основная навигация' })
    await shop.getByRole('button', { name: /^Открыть Товар для проверки/ }).first().click()
    const dialog = shop.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Размер 40', exact: true }).click()
    await dialog.getByRole('button', { name: 'Добавить в корзину', exact: true }).click()
    await dialog.waitFor({ state: 'detached' })
    await buyerNav.getByRole('button', { name: 'Корзина', exact: true }).click()
    for (const variant of storeVariants) {
      await theme(variant.id)
      assert.match(await shop.locator('.cart-total').innerText(), /2\s*490/)
      assert.equal(await liveFrame().evaluate(() => performance.timeOrigin), buyerOrigin)
    }
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await page.getByLabel('Дизайн', { exact: true }).inputValue(), 'atelier')
    assert.equal(await page.getByLabel('Название магазина', { exact: true }).inputValue(), 'Длинное название магазина для просмотра')
    await shop.locator('.product-card').first().waitFor()
    await showOptions()
    await page.getByRole('button', { name: 'Сбросить', exact: true }).click()
    await shop.locator('.brand-name').filter({ hasText: /^Your name$/ }).waitFor()
    await page.getByRole('button', { name: 'Админка', exact: true }).click()
    await shop.getByRole('heading', { name: 'Товар для проверки', exact: true }).waitFor()
    await nav.getByRole('button', { name: 'Коды', exact: true }).click()
    await shop.getByRole('heading', { name: 'LOCALQA', exact: true }).waitFor()
    await nav.getByRole('button', { name: 'Администраторы', exact: true }).click()
    await shop.getByText('ID 123456789', { exact: true }).waitFor()
    await nav.getByRole('button', { name: 'Товары', exact: true }).click()
    await shop.getByRole('button', { name: 'Удалить «Товар для проверки»', exact: true }).click()
    await shop.getByRole('button', { name: 'Удалить товар', exact: true }).click()
    await shop.getByRole('heading', { name: 'Пока нет товаров', exact: true }).waitFor()
    await theme('frost'); await theme('sport')
    await page.goBack()
    await liveFrame().waitForFunction(() => document.documentElement.dataset.style === 'frost')
    assert.equal(await page.getByLabel('Дизайн', { exact: true }).inputValue(), 'frost')
    await page.goForward()
    await liveFrame().waitForFunction(() => document.documentElement.dataset.style === 'sport')
    assert.deepEqual(errors, [])
    assert.deepEqual(apiRequests, [], 'Local demo must not send API requests to the real shop')
    await writeFile(resolve(out, 'store-showcase.json'), JSON.stringify({ origin, passed: true, styles: 10, captures, checks: ['40 admin renders', 'five admin sections in every theme', 'settings disclosure: Enter, Escape, returned focus, no iframe reload', 'empty initial shop', 'create edit delete product', 'settings persist', 'unsaved form survives style change', 'customer sees added product', 'cart and current tab survive ten theme switches', 'name and reset', 'reload', 'history', 'zero backend requests'], errors, apiRequests }, null, 2))
    console.log('PASS Store: ten admin designs × four widths, empty shop, local CRUD, settings, customer view, cart, name, history, no backend requests')
  } catch (error) {
    await page.screenshot({ path: resolve(out, 'store-failure.png') }).catch(() => {})
    console.error(await liveFrame()?.locator('[role="alert"]').allTextContents())
    throw error
  } finally { await context.close() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(resolve(root, 'base/package.json'))
  const { chromium } = require('playwright'), out = resolve(root, 'artifacts/review')
  await mkdir(out, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try { await checkStoreShowcase({ browser, origin: process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4180', root, out, capturePreviews: process.argv.includes('--previews') }) }
  finally { await browser.close() }
}
