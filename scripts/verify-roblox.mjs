import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(resolve('base/package.json'))
const { chromium } = require('playwright')
const origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:4182'
const out = resolve('artifacts/roblox')
const expected = 'loadstring(game:HttpGet("https://raw.githubusercontent.com/saint-tools/SaintHubScripts/main/Loader.lua"))()'
const roGhoul = 'loadstring(game:HttpGet("https://raw.githubusercontent.com/tokyotokyo-dev/roghoul/refs/heads/main/roghoul.lua"))()'
const toiletTowerDefense = await readFile('gallery/scripts/toilet-tower-defense.lua', 'utf8')
assert.equal(createHash('sha256').update(toiletTowerDefense).digest('hex'), '444f430fbc5067606e5d050e2801ad66d7d8dc2a4ee5614dbf6ba4b6093917c2', 'TTD must preserve the supplied file')
const games = ['murder-mystery-2', 'rivals', 'anime-adventures', 'ro-ghoul', 'toilet-tower-defense']
const titles = ['Murder Mystery 2', 'Rivals', 'Anime Adventures', 'Ro-Ghoul', 'Toilet Tower Defense']
const codes = [expected, expected, expected, roGhoul, toiletTowerDefense]
const descriptionItems = [6, 69, 8, 1, 1]
const normalizeNewlines = source => source.replace(/\r\n/g, '\n')
const invite = '**/api/v10/invites/2YmjZ9wMUy?*'
const widget = '**/api/guilds/*/widget.json'
const fixture = { guild: { id: '1328396546126909471', name: 'SaintHub | Roblox', icon: null, description: null }, approximate_member_count: 2087, approximate_presence_count: 288, channel: { id: '1328396547305504891', name: 'rules' } }
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const errors = [], records = []
let widgetRequests = 0
const contextFor = async (locale = 'en', appearance = 'dark', width = 1440) => {
  const context = await browser.newContext({ viewport: { width, height: width > 700 ? 1000 : 844 }, hasTouch: width === 320, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(({ locale, appearance }) => { localStorage.setItem('portfolio:locale', locale); localStorage.setItem('portfolio:appearance', appearance) }, { locale, appearance })
  await context.route(widget, route => { widgetRequests++; return route.fulfill({ status: 403, json: { code: 50004 } }) })
  return context
}
const checkLayout = async page => {
  const result = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    escaped: [...document.querySelectorAll('.roblox-section h2,.roblox-section h3,.roblox-section p,.roblox-section pre,.roblox-section a,.roblox-section button')].flatMap(element => {
      const bounds = element.getBoundingClientRect()
      return bounds.width && (bounds.left < -1 || bounds.right > innerWidth + 1) ? [element.textContent] : []
    }),
    clipped: [...document.querySelectorAll('.roblox-section h2,.roblox-section pre')].filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.textContent),
  }))
  assert.ok(result.overflow <= 1, JSON.stringify(result))
  assert.deepEqual(result.escaped, [])
  assert.deepEqual(result.clipped, [])
  return result
}
try {
  for (const locale of ['ru', 'en']) for (const appearance of ['light', 'dark']) {
    const context = await contextFor(locale, appearance)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`${origin}/?section=roblox`, { waitUntil: 'networkidle' })
    await page.locator('.discord-counts').waitFor({ timeout: 20000 })
    assert.deepEqual(await page.locator('.roblox-card h2').allTextContents(), titles)
    assert.equal(await page.locator('.discord-invite').getAttribute('href'), 'https://discord.gg/2YmjZ9wMUy')
    const community = await page.locator('.discord-community').innerText()
    assert.match(community, /SaintHub \| Roblox/)
    assert.ok(!community.includes('undefined') && !community.includes('NaN'))
    assert.equal(await page.locator('.discord-channels,.discord-updated').count(), 0)
    assert.equal(await page.locator('.discord-community h3,.discord-community ul').count(), 0)
    for (const image of await page.locator('.roblox-avatar img').all()) {
      assert.deepEqual(await image.evaluate(async image => { await image.decode(); return [image.naturalWidth, image.naturalHeight] }), [512, 512])
    }
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
      await page.evaluate(() => scrollTo(0, 0))
      const list = await checkLayout(page)
      await page.screenshot({ path: resolve(out, `list-${locale}-${appearance}-${width}.png`), fullPage: true })
      await page.locator('.roblox-card h2 a').first().click()
      assert.equal(new URL(page.url()).searchParams.get('script'), games[0])
      assert.equal(await page.locator('h1').innerText(), titles[0])
      assert.equal(await page.locator('.script-source code').textContent(), expected)
      const detail = await checkLayout(page)
      await page.locator('.script-source button').click()
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected)
      assert.match(await page.locator('.script-copy-status').textContent(), locale === 'ru' ? /буфер/ : /clipboard/)
      await page.screenshot({ path: resolve(out, `detail-${locale}-${appearance}-${width}.png`), fullPage: true })
      await page.locator('.script-back').click()
      assert.equal(await page.locator('.roblox-card').count(), 5)
      const added = []
      for (const index of [3, 4]) {
        await page.locator('.roblox-card h2 a').nth(index).click()
        assert.equal(await page.locator('.script-source code').textContent(), codes[index])
        await page.locator('.script-source button').click()
        assert.equal(normalizeNewlines(await page.evaluate(() => navigator.clipboard.readText())), normalizeNewlines(codes[index]))
        if (index === 3) assert.equal(await page.locator('.script-note').textContent(), 'Full deobfuscated.')
        const layout = await checkLayout(page)
        if (index === 4) {
          const pre = page.locator('.script-source pre')
          const scroll = await pre.evaluate(element => ({ height: element.clientHeight, content: element.scrollHeight }))
          assert.ok(scroll.content > scroll.height * 3)
          assert.ok(scroll.height <= 690)
          await pre.focus()
          await page.keyboard.press('PageDown')
          await page.waitForFunction(() => document.querySelector('.script-source pre').scrollTop > 0)
          await pre.evaluate(element => { element.scrollTop = element.scrollHeight })
          assert.ok(await pre.evaluate(element => element.scrollTop + element.clientHeight >= element.scrollHeight - 1))
          await pre.evaluate(element => { element.scrollTop = 0 })
        }
        await page.evaluate(() => scrollTo(0, 0))
        await page.screenshot({ path: resolve(out, `${games[index]}-${locale}-${appearance}-${width}.png`), fullPage: true })
        added.push({ id: games[index], layout, copiedFullSource: true })
        await page.locator('.script-back').click()
      }
      records.push({ locale, appearance, width, list, detail, added, copiedExactLoader: true, community })
    }
    for (const [index, id] of games.entries()) {
      await page.locator('.roblox-card h2 a').nth(index).click()
      assert.equal(await page.locator('h1').textContent(), titles[index])
      assert.equal(await page.locator('.script-source code').textContent(), codes[index])
      await page.reload({ waitUntil: 'networkidle' })
      assert.equal(new URL(page.url()).searchParams.get('script'), id)
      const description = page.locator('.script-description')
      assert.equal(await description.locator('li').count(), descriptionItems[index])
      assert.equal(await description.evaluate(element => element.open), true)
      assert.ok(await description.evaluate(element => element.getBoundingClientRect().top >= document.querySelector('.script-source pre').getBoundingClientRect().bottom))
      await description.locator('summary').focus()
      await page.keyboard.press('Enter')
      assert.equal(await description.evaluate(element => element.open), false)
      if (index === 1) {
        await page.locator('.locale-toggle').click()
        await page.locator('.appearance-toggle').click()
        assert.equal(await description.evaluate(element => element.open), false, 'preferences must retain collapsed description')
        assert.equal(new URL(page.url()).searchParams.get('script'), id)
        await page.locator('.locale-toggle').click()
        await page.locator('.appearance-toggle').click()
      }
      await description.locator('summary').focus()
      await page.keyboard.press('Space')
      assert.equal(await description.evaluate(element => element.open), true)
      await page.locator('.script-back').click()
    }
    await page.locator('.roblox-card h2 a').first().focus()
    await page.keyboard.press('Enter')
    assert.ok(await page.locator('#gallery-title').evaluate(element => element === document.activeElement))
    await page.goBack()
    assert.equal(await page.locator('.roblox-card').count(), 5)
    await page.goForward()
    assert.equal(await page.locator('.script-source code').textContent(), expected)
    await page.locator('.locale-toggle').click()
    await page.locator('.appearance-toggle').click()
    assert.equal(new URL(page.url()).searchParams.get('script'), games[0])
    assert.equal(await page.locator('.script-source code').textContent(), expected)
    await context.close()
  }

  const recovery = await contextFor()
  let requests = 0
  await recovery.route(invite, route => {
    requests++
    return requests === 1 ? route.fulfill({ status: 503, json: { message: 'Test outage' } }) : route.fulfill({ json: fixture })
  })
  const offline = await recovery.newPage()
  offline.on('pageerror', error => errors.push(error.message))
  await offline.clock.install()
  await offline.goto(`${origin}/?section=roblox`, { waitUntil: 'networkidle' })
  await offline.locator('.discord-error button').waitFor()
  assert.equal(await offline.locator('.discord-invite').getAttribute('href'), 'https://discord.gg/2YmjZ9wMUy')
  await offline.locator('.discord-error button').click()
  await offline.locator('.discord-counts').waitFor()
  assert.equal(await offline.locator('.discord-error').count(), 0)
  assert.equal(await offline.locator('.discord-channels,.discord-updated').count(), 0)
  assert.equal(requests, 2)
  for (let cycle = 0; cycle < 3; cycle++) {
    await offline.clock.fastForward(10000)
    await offline.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await offline.waitForTimeout(50)
    assert.equal(requests, 2, 'visibility changes after Retry must respect the one-minute cache')
  }
  const refreshed = offline.waitForResponse(response => response.url().includes('/invites/'))
  await offline.clock.fastForward(31000)
  await refreshed
  assert.equal(requests, 3, 'the next scheduled minute must still refresh after Retry')
  await writeFile(resolve(out, 'refresh.json'), JSON.stringify({ initialFailureRequests: 1, afterRetry: 2, visibilityEventsWithinThirtySeconds: 3, requestsAfterVisibilityEvents: 2, afterNextMinute: requests }, null, 2))
  await offline.screenshot({ path: resolve(out, 'discord-recovered.png'), fullPage: true })
  await recovery.close()

  const denied = await contextFor()
  await denied.addInitScript(() => Object.defineProperty(navigator.clipboard, 'writeText', { value: () => Promise.reject(new Error('Clipboard denied')) }))
  await denied.route(invite, route => route.fulfill({ status: 503, json: { message: 'Test outage' } }))
  const manual = await denied.newPage()
  await manual.goto(`${origin}/?section=roblox&script=toilet-tower-defense`, { waitUntil: 'networkidle' })
  await manual.locator('.script-source button').click()
  assert.match(await manual.locator('.script-copy-status').textContent(), /Code selected/)
  assert.ok(normalizeNewlines(await manual.evaluate(() => getSelection().toString())).replace(/\n$/, '') === normalizeNewlines(toiletTowerDefense).replace(/\n$/, ''), 'manual selection must include the complete supplied script; browser selection may omit its final newline')
  await denied.close()
  assert.deepEqual(errors, [])
  assert.equal(widgetRequests, 0, 'the removed channel block must not request the widget')
  await writeFile(resolve(out, 'verification.json'), JSON.stringify({ origin, records, pageErrors: errors, widgetRequests, scenarios: ['Five official 512px icons', 'RU/EN and both themes at 320/390/768/1440', 'All five script routes and deep reload', 'All five descriptions below code; 6/69/8/1/1 feature items', 'Keyboard Enter and Space collapse and expand descriptions', 'Locale and theme preserve collapsed description', 'Exact per-game clipboard content', 'Full supplied TTD file preserved and copied', 'Long script scrolls with keyboard', 'Clipboard denial selects full TTD source', 'Keyboard navigation', 'Browser back/forward', 'Preferences retain script route', 'Live Discord invite counts', 'Discord failure and retry', 'Retry followed by visibility changes stays throttled; next minute refreshes', 'Channels, channel explanation and update time removed', 'No widget requests'] }, null, 2))
  console.log('PASS Roblox: 16 layouts, five routes, per-game clipboard, full TTD source and scrolling, history, preferences, live Discord counts, recovery, cache throttle and removed channel UI')
} finally {
  await browser.close()
}
