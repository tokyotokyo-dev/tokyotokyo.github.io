import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { galleryProjects, variantUrl } from '../mini-apps/variants.mjs'
import { videoDownloaderFiles } from './video-downloader-files.mjs'
import { externalProjectFiles } from './external-project-files.mjs'

const projectFiles = {
  shain: ['.env.example', 'README.txt', 'config.py', 'database.py', 'formatters.py', 'handlers.py', 'keyboards.py', 'main.py', 'requirements.txt', 'tiktok.py', 'utils.py', 'youtube.py'],
  progrev: ['actions.py', 'config.py', 'database.py', 'main.py', 'orchestrator.py', 'requirements.txt', 'README.txt'],
  'video-downloader': videoDownloaderFiles,
  autojointg: ['.gitignore', 'README.txt', 'account_manager.py', 'accounts/example.json', 'config.py', 'create_session.py', 'joiner.py', 'links.txt', 'main.py', 'requirements.txt'],
  ...externalProjectFiles,
}

const archiveNames = {
  shain: 'youtube-tiktok-parser.zip',
  progrev: 'telegram-account-warmer.zip',
  'video-downloader': 'video-downloader.zip',
  'kwork-parser': 'kwork-parser.zip',
  'youtube-parser': 'youtube-parser.zip',
  'telegram-shop-prototype': 'telegram-shop-prototype.zip',
  'telegram-subscription-bot': 'telegram-subscription-bot.zip',
  autojointg: 'telegram-channel-joiner.zip',
}

export async function checkGalleryPreferences(page, locale, appearance) {
  assert.equal(await page.locator('html').getAttribute('lang'), locale)
  assert.equal(await page.locator('html').getAttribute('data-appearance'), appearance)
  assert.equal(await page.locator('.locale-toggle').innerText(), locale.toUpperCase(), 'Language button shows the current language')
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('portfolio:locale'), localStorage.getItem('portfolio:appearance')]), [locale, appearance])
  assert.equal(await page.locator('.portfolio-nav a[aria-current="page"]').count(), 1, 'One selected portfolio section')
  const navigation = page.locator('.portfolio-nav a')
  assert.equal(await navigation.count(), 6, 'Six portfolio section links')
  assert.equal(await navigation.first().innerText(), locale === 'ru' ? 'Основные продукты' : 'Core Products', 'Core Products is the first localized navigation item')
  assert.equal(await navigation.first().getAttribute('href'), '/?section=core-products', 'Core Products has a direct route')
}

export async function checkLinks(page, locale) {
  assert.equal(new URL(page.url()).searchParams.get('section'), 'links', 'Links has its own portfolio section')
  assert.equal(await page.locator('#links').count(), 1, 'Links section is present')
  assert.equal(await page.locator('#links-title').innerText(), locale === 'ru' ? 'Мои соцсети' : 'My social profiles', 'Localized Links heading')
  const about = page.locator('.portfolio-about')
  assert.equal(await about.locator('h2').innerText(), locale === 'ru' ? 'Обо мне' : 'About me', 'Localized About heading')
  assert.equal(await about.locator('.portfolio-about-list li').count(), 6, 'About lists the supplied work areas')
  assert.match(await about.innerText(), /TypeScript, React, Three\.js \(WebGL \/ R3F\)/, 'About shows the supplied stack')
  assert.match(await about.innerText(), /Bug Hunting & QA \(security-first approach & API testing\)/, 'About shows the supplied background')
  const cross = page.locator('.portfolio-cross-background')
  assert.equal(await cross.count(), 1, 'Portfolio has one decorative cross background')
  assert.equal(await cross.getAttribute('src'), '/wallpapers/portfolio-cross.html')
  assert.equal(await cross.getAttribute('aria-hidden'), 'true')
  const motionToggle = page.locator('.cross-motion-toggle')
  const wasPaused = await motionToggle.getAttribute('aria-pressed')
  await motionToggle.click()
  assert.notEqual(await motionToggle.getAttribute('aria-pressed'), wasPaused, 'Cross pause button changes its state')
  assert.equal(await page.evaluate(() => localStorage.getItem('portfolio:cross-paused')), String(wasPaused !== 'true'), 'Cross pause choice is saved')
  assert.equal(await motionToggle.getAttribute('aria-label'), (wasPaused === 'true')
    ? locale === 'ru' ? 'Приостановить вращение креста' : 'Pause cross rotation'
    : locale === 'ru' ? 'Возобновить вращение креста' : 'Resume cross rotation')
  await motionToggle.click()
  assert.equal(await motionToggle.getAttribute('aria-pressed'), wasPaused, 'Cross pause button restores its previous state')
  assert.equal(await page.evaluate(() => localStorage.getItem('portfolio:cross-paused')), String(wasPaused === 'true'), 'Restored cross state is saved')
  assert.equal(await motionToggle.getAttribute('aria-label'), locale === 'ru' ? 'Приостановить вращение креста' : 'Pause cross rotation')
  assert.equal(await page.locator('.portfolio-links-list').count(), 1, 'Links use one unframed list')
  const telegram = page.locator('.portfolio-link-telegram')
  assert.equal(await telegram.count(), 1, 'Telegram access link is present')
  assert.equal(await telegram.getAttribute('href'), 'https://t.me/rngtf', 'Telegram access link uses the agreed URL')
  assert.match(await telegram.innerText(), /@rngtf/, 'Telegram handle is visible')
  assert.equal(await telegram.locator('img').getAttribute('src'), '/links/telegram.svg', 'Telegram uses the exported icon')
  assert.equal(await telegram.locator('img').getAttribute('alt'), '', 'Telegram icon has empty alt text')
  assert.equal(await telegram.locator('img').getAttribute('aria-hidden'), 'true', 'Telegram icon is hidden from assistive technology')
  const discord = page.locator('.portfolio-link-discord')
  assert.equal(await discord.count(), 1, 'Discord display is present')
  assert.match(await discord.innerText(), /k1lledname/, 'Discord username is visible')
  assert.equal(await discord.locator('a').count(), 0, 'Discord username does not invent an invite URL')
  assert.equal(await discord.locator('img').getAttribute('src'), '/links/discord.svg', 'Discord uses the exported icon')
  assert.equal(await discord.locator('img').getAttribute('alt'), '', 'Discord icon has empty alt text')
  assert.equal(await discord.locator('img').getAttribute('aria-hidden'), 'true', 'Discord icon is hidden from assistive technology')
  await Promise.all([telegram.locator('img').evaluate(image => image.decode()), discord.locator('img').evaluate(image => image.decode())])
  assert.ok(await telegram.locator('img').evaluate(image => image.naturalWidth > 0), 'Telegram brand icon loads')
  assert.ok(await discord.locator('img').evaluate(image => image.naturalWidth > 0), 'Discord brand icon loads')
  const github = page.locator('.portfolio-link-github')
  assert.equal(await github.getAttribute('href'), 'https://github.com/tokyotokyo-dev', 'GitHub link uses the provided profile')
  assert.match(await github.innerText(), /tokyotokyo-dev/, 'GitHub username is visible')
  assert.equal(await github.getAttribute('rel'), 'noopener noreferrer', 'GitHub opens safely in a new tab')
  assert.equal(await github.locator('img').getAttribute('src'), '/links/github.svg', 'GitHub uses its SVG icon')
  assert.equal(await github.locator('img').getAttribute('alt'), '', 'GitHub icon has empty alt text')
  assert.equal(await github.locator('img').getAttribute('aria-hidden'), 'true', 'GitHub icon is hidden from assistive technology')
  await github.locator('img').evaluate(image => image.decode())
  assert.ok(await github.locator('img').evaluate(image => image.naturalWidth > 0), 'GitHub brand icon loads')
  assert.equal(await page.locator('.gallery-footer').count(), 0, 'Links section has no back-to-top footer')
}

export async function checkMiniAppOrder(page) {
  const locale = await page.locator('html').getAttribute('lang')
  assert.ok(['ru', 'en'].includes(locale), 'Supported gallery language')
  const firstIds = ['engine', 'terrarium', 'store', 'lock', 'pixels']
  const lastIds = ['turntable', 'maze']
  assert.deepEqual(galleryProjects.slice(0, 5).map(project => project.id), firstIds, 'Agreed first five Mini-apps')
  assert.deepEqual(galleryProjects.slice(-2).map(project => project.id), lastIds, 'Turntable and Fog Maze remain at the bottom')
  const links = await page.locator('.variant-project').evaluateAll(elements => elements.map(element => element.getAttribute('href')))
  assert.deepEqual(links, galleryProjects.map(project => variantUrl(project)), 'Rendered Mini-apps follow the registered order')
  for (const [removedId, folder] of [['core', '11-core'], ['sand', '12-sand'], ['drive', '18-drive']]) {
    assert.equal(galleryProjects.some(project => project.id === removedId), false, `${removedId}: removed from the gallery`)
    assert.equal(links.some(href => href.includes(`/mini-apps/${folder}/`)), false, `${removedId}: no gallery link`)
  }
  const store = page.locator('.variant-project[href^="/mini-apps/store/"]')
  assert.equal(await store.count(), 1, 'One unified store card')
  assert.ok(links.findIndex(href => href.startsWith('/mini-apps/store/')) > 0, 'The store is not the first Mini-app')
  const titles = await page.locator('.variant-card h2').allTextContents()
  assert.deepEqual(titles.slice(0, 5), locale === 'ru'
    ? ['Engine Lab', 'Террариум', 'Магазин', 'Отмычка', 'Пиксельные стикеры']
    : ['Engine Lab', 'Terrarium', 'Store', 'Lockpick', 'Pixel Stickers'])
  assert.deepEqual(titles.slice(-2), locale === 'ru'
    ? ['Виниловый пульт', 'Туман'] : ['Turntable', 'Fog Maze'])
  const projectStacks = {
    engine: 'TypeScript, React, Canvas 2D, Web Audio API, AudioWorklet',
    terrarium: 'TypeScript, React, Three.js, WebGL, Blender (glTF/GLB)',
    store: 'TypeScript, React, Express, SQLite',
    lock: 'TypeScript, React, Web Audio API',
    pixels: 'TypeScript, React, Canvas 2D',
    lofi: 'TypeScript, React, Web Audio API',
    glitch: 'TypeScript, React, Canvas 2D, Web Workers',
    aquarium: 'TypeScript, React, Three.js, WebGL, Blender (glTF/GLB)',
    turntable: 'TypeScript, React, Web Audio API, AudioWorklet',
    maze: 'TypeScript, React, Canvas 2D, Web Audio API',
  }
  for (const project of galleryProjects) {
    assert.equal(await page.locator(`#project-${project.id}-stack`).innerText(), `${locale === 'ru' ? 'Стек' : 'Stack'}: ${projectStacks[project.id]}`, `${project.id}: visible localized technology stack`)
    assert.equal(await page.locator(`#project-${project.id}-title a`).getAttribute('aria-describedby'), `project-${project.id}-description project-${project.id}-stack`)
  }
  const sceneClaims = await page.locator('.variant-card p[id$="-description"]').evaluateAll(elements => elements.filter(element => /Blender|Three\.js|WebGL/.test(element.textContent)).map(element => element.id).sort())
  assert.deepEqual(sceneClaims, ['project-aquarium-description', 'project-terrarium-description'], 'Blender and Three.js claims belong to the two verified 3D projects')
  for (const id of ['aquarium', 'terrarium']) {
    const description = await page.locator(`#project-${id}-description`).innerText()
    assert.match(description, /Blender/)
    assert.match(description, /Three\.js\/WebGL/)
    assert.match(description, locale === 'ru' ? /текстур/ : /textur/, `${id}: describes Blender texture preparation`)
    if (id === 'terrarium') assert.match(description, locale === 'ru' ? /Ручное моделирование/ : /Hand modeling/)
  }
}

export async function checkDownloadProject(page, project, locale) {
  assert.ok(Object.hasOwn(projectFiles, project), 'Known download project')
  assert.ok(['ru', 'en'].includes(locale), 'Supported download language')
    const bot = ['shain', 'video-downloader', 'telegram-shop-prototype', 'telegram-subscription-bot'].includes(project)
    assert.equal(new URL(page.url()).searchParams.get('section'), bot ? 'bots' : 'other', 'Download is in its own portfolio section')
    const expectedProjects = bot ? ['shain', 'video-downloader', 'telegram-shop-prototype', 'telegram-subscription-bot'] : ['progrev', 'kwork-parser', 'youtube-parser', 'autojointg']
    assert.deepEqual(await page.locator('.download-project').evaluateAll(elements => elements.map(element => element.id)), expectedProjects, 'Exact projects in the selected section')
  assert.equal(await page.locator('.variant-card,.roblox-card,.portfolio-empty').count(), 0)
  const card = page.locator(`.download-project#${project}`)
  assert.equal(await card.count(), 1)
   assert.equal(await page.locator(bot ? '#progrev' : '#shain,#video-downloader,#telegram-shop-prototype,#telegram-subscription-bot').count(), 0, 'Bots and other projects remain separate')
   const titles = {
     shain: ['Ютуб-тикток парсер.', 'Youtube-tiktok parser.'],
    progrev: ['Прогрев Telegram-аккаунтов', 'Telegram account warmer'],
    'video-downloader': ['Загрузчик видео', 'Video Downloader'],
    'kwork-parser': ['Kwork Parser', 'Kwork Parser'],
     'youtube-parser': ['Парсер ютуб-каналов', 'YouTube Channel Parser'],
       'telegram-shop-prototype': ['Прототип магазина телеграм', 'Telegram Shop Prototype'],
      'telegram-subscription-bot': ['Telegram-бот подписок', 'Telegram Subscription Bot'],
      autojointg: ['Автовступление в телеграм-каналы', 'Autojointg'],
   }
  assert.equal(await card.locator('h2').textContent(), titles[project][locale === 'ru' ? 0 : 1])
  const stacks = {
    shain: 'Python, aiogram, TikTokApi, Playwright',
    'video-downloader': 'Python, aiogram, yt-dlp, SQLite',
    'telegram-shop-prototype': 'Python, python-telegram-bot',
    'telegram-subscription-bot': 'Python, aiogram, SQLAlchemy, SQLite',
    progrev: 'Python, Pyrogram, SQLite, APScheduler',
    'kwork-parser': 'Python, Playwright, aiogram, SQLite, APScheduler',
    'youtube-parser': 'Python, YouTube Data API, Playwright, openpyxl',
    autojointg: 'Python, Telethon',
  }
  assert.equal(await card.locator('.project-stack').innerText(), `${locale === 'ru' ? 'Стек' : 'Stack'}: ${stacks[project]}`, `${project}: visible localized technology stack`)
    const description = project === 'telegram-subscription-bot'
      ? locale === 'ru'
        ? 'Шаблон Telegram-бота подписок на aiogram с профилем, админ-панелью, SQLite и интеграциями Telegram Stars и CryptoBot. СБП: заглушка; выдача VPN-доступа не подключена.'
        : 'An aiogram subscription bot template with profiles, an admin panel, SQLite, and Telegram Stars and CryptoBot integrations. SBP is a stub; VPN provisioning is not connected.'
      : project === 'autojointg'
      ? locale === 'ru'
        ? 'CLI-утилита на Python для последовательного вступления нескольких аккаунтов Telegram в каналы.'
       : 'A Python CLI utility for sequentially joining channels with multiple Telegram user accounts.'
     : project === 'video-downloader'
     ? locale === 'ru' ? 'Telegram-бот для скачивания видео по ссылке с выбором качества.' : 'A Telegram bot that downloads linked videos with a quality choice.'
     : project === 'shain'
     ? locale === 'ru' ? 'Telegram-бот для публичной статистики TikTok и YouTube.' : 'A Telegram bot for public TikTok and YouTube statistics.'
     : project === 'progrev'
     ? locale === 'ru' ? 'Утилита для прогрева аккаунтов Телеграм.' : 'A utility for warming up Telegram accounts.'
     : project === 'kwork-parser'
     ? locale === 'ru'
       ? 'Парсер Kwork с уведомлениями в Telegram: сообщения, просмотры, заказы и сводка.'
       : 'A Kwork parser with Telegram alerts for messages, views, orders, and summaries.'
      : project === 'youtube-parser'
      ? locale === 'ru'
        ? 'Поиск игровых YouTube-каналов, фильтрация по географии и статистике, поиск email и экспорт XLSX.'
        : 'Finds gaming YouTube channels, filters them by geography and statistics, extracts emails, and exports XLSX.'
      : locale === 'ru'
        ? 'Прототип Telegram-магазина с inline-меню для VPN, Telegram Stars и Premium.'
        : 'A Telegram shop prototype with inline menus for VPN, Telegram Stars, and Premium.'
  assert.equal(await card.locator('.download-project-intro > p').first().innerText(), description)
   const download = card.getByRole('link', { name: locale === 'ru' ? 'Скачать ZIP' : 'Download ZIP', exact: true })
   const archiveName = archiveNames[project]
   assert.ok(archiveName, `${project}: explicit archive filename`)
   assert.equal(await download.getAttribute('href'), `/downloads/${archiveName}`)
   assert.equal(await download.getAttribute('download'), archiveName)
  assert.ok(await download.isVisible())
  assert.equal(await card.getAttribute('aria-labelledby'), `${project}-title`)
   assert.equal(await card.locator('h2').getAttribute('id'), `${project}-title`)
   if (bot) assert.equal(await page.locator('.telegram-bots').getAttribute('aria-label'), locale === 'ru' ? 'Telegram-боты' : 'Telegram bots')
   if (project === 'video-downloader') {
    assert.equal(await card.locator('details').count(), 2)
    assert.equal(await card.locator('ul li').count(), 4)
    assert.equal(await card.locator('ol li').count(), 3)
     const setupText = await card.locator('ol').textContent()
     const featureText = await card.locator('ul').textContent()
     assert.match(setupText, /FFmpeg.*Deno/s)
     assert.match(setupText, /BOT_TOKEN/)
     assert.match(setupText, /python main\.py --check/)
     assert.match(setupText, /python main\.py\./)
     assert.doesNotMatch(setupText, /python bot\.py/)
     assert.match(featureText, /SQLite/)
    }
    if (project === 'kwork-parser' || project === 'youtube-parser') {
      assert.equal(await card.locator('details').count(), 2)
      assert.equal(await card.locator('ul li').count(), 4)
      assert.equal(await card.locator('ol li').count(), 3)
      const setupText = await card.locator('ol').textContent()
      assert.match(setupText, /Python 3\.1[12]\+/)
      assert.match(setupText, /playwright install chromium/)
      assert.match(setupText, /python main\.py/)
    }
    if (project === 'telegram-shop-prototype') {
      assert.equal(await card.locator('details').count(), 2)
      assert.equal(await card.locator('ul li').count(), 4)
      assert.equal(await card.locator('ol li').count(), 3)
      const setupText = await card.locator('ol').textContent()
      const featureText = await card.locator('ul').textContent()
      assert.match(setupText, /Python 3\.11\+/)
      assert.match(setupText, /BOT_TOKEN/)
      assert.match(setupText, /python bot\.py/)
      assert.ok(featureText.includes(locale === 'ru'
        ? 'Платежи, VPN-серверы и выдача ключей не реализованы.'
        : 'Payments, VPN servers, and key delivery are not implemented.'))
    }
    if (project === 'telegram-subscription-bot') {
      assert.equal(await card.locator('details').count(), 2)
      assert.equal(await card.locator('ul li').count(), 6)
      assert.equal(await card.locator('ol li').count(), 6)
      const setupText = await card.locator('ol').textContent()
      const featureText = await card.locator('ul').textContent()
      assert.match(setupText, /Python 3\.10\+/)
      assert.match(setupText, /pip install -r requirements\.txt/)
      assert.match(setupText, /Activate\.ps1/)
      assert.match(setupText, /\.env\.example/)
      assert.match(setupText, /python main\.py/)
      assert.match(featureText, /CryptoBot/)
      assert.match(featureText, /Stars/)
      assert.match(featureText, locale === 'ru' ? /СБП/ : /SBP/)
      assert.match(featureText, /VPN/)
    }
    if (project === 'shain') {
      assert.equal(await card.locator('details').count(), 2)
      const features = await card.locator('li').allTextContents()
     assert.deepEqual(features.slice(0, 3), locale === 'ru' ? [
       'Публичная статистика профилей TikTok: подписчики, лайки, просмотры и последние видео.',
       'Публичная статистика каналов и видео YouTube: подписчики, просмотры и данные видео.',
       'Меню Telegram-бота принимает идентификаторы и ссылки.',
     ] : [
       'Public TikTok profile statistics: followers, likes, views, and recent videos.',
       'Public YouTube channel and video statistics: subscribers, views, and video data.',
       'The Telegram bot menu accepts identifiers and links.',
     ])
     const setupText = await card.locator('ol').textContent()
     assert.match(setupText, /Python 3\.11\+/)
     assert.match(setupText, /playwright install chromium/)
     assert.match(setupText, /BOT_TOKEN/)
     assert.match(setupText, /ADMIN_IDS/)
      assert.match(setupText, /python main\.py/)
    }
    if (project === 'autojointg') {
      assert.equal(await card.locator('details').count(), 2)
      const features = await card.locator('details').first().locator('li').allTextContents()
      assert.deepEqual(features, locale === 'ru' ? [
        'Работа с несколькими аккаунтами Telegram через пары файлов .session и .json в папке accounts.',
        'Читает публичные адреса каналов и пригласительные ссылки из links.txt.',
        'Обрабатывает аккаунты по очереди, пакетами до трёх ссылок.',
        'Задержки 5-15 минут со случайным разбросом; паузы 30-60 минут, когда другие аккаунты недоступны.',
        'После FloodWait ждёт или переключает очередь на другой доступный аккаунт.',
        'Корректная остановка через Ctrl+C.',
      ] : [
        'Works with .session and .json file pairs in the accounts folder for multiple Telegram user accounts.',
        'Reads public channel links and invite links from links.txt.',
        'Processes accounts in turn, up to three links per batch.',
        'Delays of 5-15 minutes with jitter; pauses of 30-60 minutes when no other accounts are available.',
        'After FloodWait, it waits or switches the queue to another available account.',
        'Graceful shutdown with Ctrl+C.',
      ])
      const setup = card.locator('details').nth(1)
      const setupText = await setup.textContent()
      assert.match(setupText, /Python 3\.10\+/)
      assert.match(setupText, /python -m pip install -r requirements\.txt/)
      assert.match(setupText, /python create_session\.py/)
      assert.match(setupText, /python main\.py/)
    }
}

export async function checkProjectArchive(page, project, root) {
  assert.ok(Object.hasOwn(projectFiles, project), 'Known archive project')
  const archiveName = archiveNames[project]
  assert.ok(archiveName, `${project}: explicit archive filename`)
  const expected = projectFiles[project].map(name => `${project}/${name}`).sort()
  const archivePath = `public/downloads/${archiveName}`
  const packagedBytes = await readFile(resolve(root, archivePath))
  const downloadLink = page.locator(`#${project} .project-download`)
  assert.equal(await downloadLink.getAttribute('href'), `/downloads/${archiveName}`)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    downloadLink.click(),
  ])
  assert.equal(download.suggestedFilename(), archiveName)
  assert.equal(await download.failure(), null, `${project}: browser download succeeded`)
  const bytes = await readFile(await download.path())
  const sha256 = value => createHash('sha256').update(value).digest('hex')
  assert.ok(bytes.equals(packagedBytes), `${project}: served ZIP is the packaged artifact`)
  const require = createRequire(resolve(root, 'base/package.json'))
  const { unzipSync } = require('fflate')
  const entries = unzipSync(bytes)
  assert.deepEqual(Object.keys(entries).sort(), expected, `${project}: exact ZIP allowlist`)
  for (const [name, contents] of Object.entries(entries)) {
    const source = await readFile(resolve(root, 'projects', name))
    assert.ok(Buffer.from(contents).equals(source), `${name}: downloaded source matches the current sanitized copy`)
  }
  return { project, bytes: bytes.byteLength, sha256: sha256(bytes), files: expected }
}
