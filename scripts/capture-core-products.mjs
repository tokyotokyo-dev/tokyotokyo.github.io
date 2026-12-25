// Playwright reads the two local renderer builds from disk. No Electron main processes or network access.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'base/package.json'))
const { chromium } = require('playwright')
const sharp = require('sharp')
const builds = { 'saint-quests': '../discord_quests/out/renderer', sainthours: '../Nakrutka_chasov/dist' }
const date = new Date('2026-12-25T17:32:00Z')
const out = resolve(root, 'artifacts/core-products/captures')
const errors = []

async function openRenderer(browser, product, language, theme, viewport, init) {
  const page = await browser.newPage({ viewport, colorScheme: theme, locale: language === 'ru' ? 'ru-RU' : 'en-GB', timeZoneId: 'UTC', serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    const file = decodeURIComponent(url.pathname).slice(1)
    if (url.origin !== 'https://capture.invalid' || !/^(index\.html|assets\/[\w .-]+\.(?:css|js|woff2?|mp4|png|jpg))$/.test(file)) {
      errors.push(`Blocked unexpected request: ${url.origin}`)
      return route.abort()
    }
    return route.fulfill({ path: resolve(root, builds[product], file) })
  })
  await page.clock.install({ time: new Date(+date - 2000) })
  await page.clock.pauseAt(date)
  await page.addInitScript(init, { language, theme, now: +date })
  await page.goto('https://capture.invalid/index.html')
  await page.locator('main h1').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function capture(page, product, name, language) {
  const dir = resolve(out, product)
  await mkdir(dir, { recursive: true })
  const text = await page.locator('body').innerText()
  assert.doesNotMatch(text, /Sakura Hours|браузерный просмотр|Проверка границ окна|Window bounds|Ошибка загрузки/i)
  if (language === 'en') assert.deepEqual(text.split('\n').filter(line => /[а-яё]/i.test(line)), [], `Untranslated text in ${name}`)
  assert.deepEqual(errors, [])
  const image = await page.screenshot({ fullPage: true, animations: 'disabled' })
  const file = `${name}-${language}.webp`
  const { width, height, size } = await sharp(image).webp({ lossless: true }).toFile(resolve(dir, file))
  console.log(product, file, width, height, size)
}

function questsFixture({ language, theme, now }) {
  const ru = language === 'ru'
  const names = ru ? ['Зимняя экспедиция', 'Первый полёт', 'Северное сияние', 'Ночная смена'] : ['Winter expedition', 'First flight', 'Northern lights', 'Night shift']
  const rewards = (ru ? ['Зимний набор', 'Орбы за полёт', 'Рамка «Полярное сияние»', 'Ночной набор', 'Орбы за экспедицию'] : ['Winter pack', 'Flight Orbs', 'Aurora frame', 'Night pack', 'Expedition Orbs']).map((title, i) => ({
    id: `gift-${i}`, title, kind: ['code', 'orbs', 'other', 'code', 'orbs'][i], amount: [null, 350, null, null, 500][i],
    questId: null, hasCode: i === 0 || i === 3, copied: i === 3, createdAt: now - i * 86400000,
    scenarioTaskId: `event-${i % 4}`, scenarioTaskTitle: names[i % 4], scenarioStatus: i === 2 ? 'claimable' : 'received',
  }))
  const settings = { language, theme, paused: true, healthcheckUrl: '', scenarioPath: 'scenario.config.json', scenarioConcurrency: 2, scenarioConnectionIds: [], scenarioTaskIds: [] }
  const profiles = [{ id: 'demo', name: ru ? 'Демо' : 'Demo' }]
  const connections = ['Atlas', 'Lyra'].map((id, i) => ({ id, label: `Demo · ${id}`, maskedApiKey: '••••••••', hasProxy: true, maskedProxy: ['SOCKS5 · ••••', 'HTTP · ••••'][i], status: 'active', lastCheckedAt: now - 240000, createdAt: now }))
  const tasks = names.slice(0, 2).map((title, i) => ({ id: ['winter', 'flight'][i], title, taskKey: ['Expedition', 'Flight'][i], durationSeconds: [900, 600][i] }))
  const listeners = {}
  const subscribe = key => fn => { listeners[key] = fn; return () => { delete listeners[key] } }
  window.saint = {
    read: async () => ({ ok: true, value: { settings, profiles, activeProfileId: 'demo', rewards, quests: [], encryptionAvailable: true } }),
    listConnections: async () => ({ ok: true, value: connections }),
    onScenarioStatus: subscribe('status'), onScenarioTasks: subscribe('tasks'), onScenarioProgress: subscribe('progress'),
    onScenarioLog: subscribe('message'), onScenarioError: subscribe('error'),
  }
  window.showSample = () => {
    listeners.status({ state: 'running', total: 2 })
    listeners.tasks(tasks)
    listeners.message({ level: 'info', message: ru ? 'Демонстрационный профиль выбран' : 'Demo profile selected' })
    connections.forEach(({ id }, i) => {
      listeners.message({ level: 'info', connectionId: id, message: tasks[i].title })
      listeners.progress({ connectionId: id, itemId: tasks[i].id, taskKey: tasks[i].title, currentSeconds: [684, 252][i], targetSeconds: tasks[i].durationSeconds })
    })
  }
}

async function quests(browser, language, theme) {
  const page = await openRenderer(browser, 'saint-quests', language, theme, { width: 1440, height: theme === 'dark' ? 1080 : 560 }, questsFixture)
  await page.locator('.connection-row').first().waitFor()
  await page.evaluate(() => window.showSample())
  await page.locator('.account-progress progress').last().waitFor()
  await page.clock.runFor(100)
  const screens = theme === 'dark' ? ['run', 'rewards', 'journal'] : ['run', 'about']
  for (const screen of screens) {
    const index = ['run', 'rewards', 'journal', 'about'].indexOf(screen)
    await page.locator('.primary-nav button').nth(index).evaluate(el => el.click())
    await page.locator(['.account-progress', '.records .record', '.log-page', 'main h1'][index]).first().waitFor()
    await page.clock.runFor(200)
    if (screen === 'run') assert.equal(await page.locator('.account-progress progress').count(), 2)
    await capture(page, 'saint-quests', `${screen}-${theme}`, language)
    if (screen === 'rewards') {
      await page.locator('.rewards-heading .ghost').evaluate(el => el.click())
      await page.locator('dialog[open]').waitFor()
      await page.clock.runFor(200)
      await capture(page, 'saint-quests', 'export-dark', language)
      await page.keyboard.press('Escape')
    }
  }
  await page.close()
}

function hoursFixture({ now }) {
  const games = [[570, 'Dota 2'], [730, 'Counter-Strike 2'], [620, 'Portal 2'], [440, 'Team Fortress 2'], [400, 'Portal'], [550, 'Left 4 Dead 2']].map(([appId, name], i) => ({
    appId, name, owned: true, iconUrl: null, steamMinutes: [3302, 6380, 621, 3040, 448, 886][i], steamUpdatedAt: now, state: 'confirmed',
  }))
  const proxies = ['North', 'West'].map((label, i) => ({ id: label, label, protocol: ['socks5', 'http'][i], host: `${label.toLowerCase()}.example`, port: [1080, 8080][i], hasAuthentication: false, state: 'available', latencyMs: [32, 48][i], checkedAt: now, error: null }))
  const accounts = ['Atlas', 'Lyra', 'Orion'].map((nickname, i) => {
    const elapsedMs = [22682, 17855, 11553][i] * 1000
    return {
      id: nickname, accountName: `demo_${nickname.toLowerCase()}`, nickname, steamId: null, avatarUrl: null, addedVia: 'qr',
      connection: 'connected', activity: 'active', games: games.slice(2 * i, 2 * i + 2), elapsedMs, totalMs: [322200000, 258700000, 116000000][i],
      sessionStartedAt: now - elapsedMs, lastLoginAt: now - elapsedMs - 60000, proxyId: proxies[i]?.id ?? null,
      hasAuthenticator: false, hasSavedSession: true, authAttemptId: null, error: null, libraryError: null, libraryReady: true,
    }
  })
  const entries = accounts.slice().reverse().flatMap(a => ['activity', 'connection'].map((category, i) => ({
    id: a.sessionStartedAt - i, at: a.sessionStartedAt - i * 60000, level: 'info', category, accountId: a.id,
    message: i ? 'Аккаунт подключён' : `Сессия начата: ${a.games[0].name}`,
  })))
  const snapshot = {
    mode: 'live', version: '0.1.1', revision: 1, at: now, secureStorageAvailable: true, accounts, authAttempts: [], imports: [], proxies,
    settings: { closeBehavior: 'tray', notifications: true, saveSessions: true, opacity: 76, blur: 20, opaqueMode: false, reduceMotion: false },
    network: { state: 'reachable', checkedAt: now, error: null }, recentLogs: entries, errorsToday: 0, queue: { running: 0, pending: 0 },
  }
  const daily = [420, 680, 330, 550, 805, 640, 868].map((mins, i) => ({ date: `2026-12-${19 + i}`, durationMs: mins * 60000 + (i === 6 ? 10000 : 0) }))
  const totalMs = daily.reduce((sum, day) => sum + day.durationMs, 0)
  const byAccount = accounts.map(({ id }, i) => ({ accountId: id, name: id, sessionCount: 7, durationMs: [62000000, 83700000, totalMs - 145700000][i] }))
  const byGame = games.map(({ appId, name }, i) => ({ appId, name, durationMs: byAccount[Math.floor(i / 2)].durationMs, sessionCount: 7 }))
  window.sakura = {
    runtime: 'electron', onSnapshot: () => () => {}, getSnapshot: async () => snapshot,
    getGames: async () => ({ games, ownershipReady: true, fetchedAt: now, error: null, steamStatsError: null }),
    getStatistics: async () => ({ totalMs, sessionCount: 21, sessions: [], byAccount, byGame, daily }),
    getLogs: async () => ({ entries, total: entries.length }),
  }
}

// Translate the screenshots in memory. The shipped Saint Hours renderer only supports Russian.
async function translateHours(page) {
  await page.evaluate(() => {
    document.documentElement.lang = 'en'
    const labels = {
      'В Steam': 'Online', 'С активностью': 'Active', 'Нужен Guard': 'Guard required', 'Отключены': 'Offline', 'С ошибкой': 'With errors',
      'Последние 30 дней': 'Last 30 days', 'Последние 90 дней': 'Last 90 days', 'Последние 365 дней': 'Last 365 days', 'Свои даты': 'Custom dates',
      'Завершать приложение': 'Quit the app', 'Предупреждения': 'Warnings', 'Ошибки': 'Errors',
      'Ваши локальные сессии': 'Your local sessions', 'Аккаунты': 'Accounts', 'Игры': 'Games', 'Статистика': 'Statistics',
      'Настройки': 'Settings', 'Логи': 'Logs', 'Прокси': 'Proxies', 'О программе': 'About', 'Добавить аккаунт': 'Add account',
      'QR-код': 'QR code', 'Логин / пароль': 'Username / password', 'Импорт maFile': 'Import maFile',
      'Steam · есть подключения': 'Steam · connected', 'Подключено аккаунтов:': 'Connected accounts:', 'Steam API доступен': 'Steam API available',
      'Старт всех': 'Start all', 'Стоп всех': 'Stop all', 'Имя, логин или SteamID': 'Name, username or SteamID',
      'Подключения и игровые сессии под вашим контролем.': 'Manage your connections and game sessions.',
      'Аккаунты в Steam': 'Accounts online', 'всего аккаунтов:': 'total accounts:', 'Игр активно': 'Active games',
      'подтверждено Steam': 'confirmed by Steam', 'Текущие сессии': 'Current sessions', 'сумма · локально': 'total · local',
      'Ошибок сегодня': 'Errors today', 'по локальным логам': 'from local logs', 'Поиск аккаунтов': 'Search accounts',
      'Состояние': 'Status', 'Ваши аккаунты': 'Your accounts', '3 аккаунта': '3 accounts', 'Все в текущем фильтре': 'All matching accounts',
      'Выбрано:': 'Selected:', 'Старт выбранных': 'Start selected', 'Стоп выбранных': 'Stop selected', 'Снять весь выбор': 'Clear selection',
      'Выбор сохраняется при смене фильтра. Команды учитывают всех выбранных, в том числе вне фильтра.': 'Changing filters keeps your selection. Actions apply to all selected accounts, including hidden ones.',
      'Способ добавления': 'Sign-in method', 'Последний успешный вход': 'Last successful sign-in', 'Steam подключён': 'Steam connected',
      'Активность идёт': 'Active', 'Текущая сессия · локально': 'Current session · local', 'История · локально': 'History · local',
      'подтверждена': 'confirmed', 'Стоп': 'Stop', 'Выбрать игры': 'Choose games', 'Отключить': 'Disconnect',
      'Подробности аккаунта': 'Account details', 'Без прокси': 'No proxy', 'Все состояния': 'All statuses',
      'Таймеры показывают текущие локальные сессии, а не гарантированные часы Steam.': 'Local session timers do not guarantee Steam playtime credit.',
      'Название или AppID': 'Name or AppID', 'Реальная библиотека и отдельный выбор для каждого аккаунта.': 'Browse your Steam library and choose games for each account.',
      'Аккаунт': 'Account', 'Игры · Atlas': 'Games · Atlas', 'Выбор сейчас недоступен': 'Selection locked',
      'Остановите активность, чтобы изменить выбранные игры.': 'Stop the session to change the selected games.',
      'Выбрано для аккаунта': 'Selected for this account', 'Библиотека аккаунта': 'Account library',
      'Одновременно можно выбрать до 32 игр. Это ограничение Steam, а не множитель часов: длительность аккаунта считается один раз.': 'Steam allows up to 32 games at once. Session time counts once per account.',
      'Обновить Steam': 'Refresh from Steam', 'Поиск игр': 'Search games', 'В библиотеке': 'In library', 'Время Steam': 'Steam playtime',
      'Показано': 'Showing', 'из': 'of', 'игр. Время Steam — официальные доступные минуты, не локальный таймер.': 'games. Steam reports playtime separately from the local timer.',
      'Добавить по AppID': 'Add by AppID', 'Название и доступность проверяются приложением, а не угадываются по номеру.': 'The app checks the game title and availability.',
      'Проверить и добавить': 'Verify and add', 'Добавление по AppID не доказывает владение игрой и не обещает начисления часов. Доступность активности определяет Steam.': 'Steam determines eligibility. Adding an AppID does not establish ownership or guarantee playtime credit.',
      'Текущий сохранённый выбор.': 'Current saved selection.', 'Сохранить выбор': 'Save selection',
      'История локальных сессий на этом устройстве.': 'Local session history on this device.', 'Обновить': 'Refresh', 'Период': 'Period',
      'С даты': 'From', 'По дату включительно': 'Through', 'Локальное время аккаунтов': 'Local account time',
      'Сумма длительностей аккаунтов, не игр.': 'Total session time across accounts.', 'Сессий за период': 'Sessions in this period',
      'По локальной истории.': 'From local history.', 'Сессии по дням': 'Daily sessions', 'Локальное время аккаунтов, без множителя выбранных игр': 'Local time counts once per account, regardless of the number of games.',
      'мин': 'min', 'Точные данные по дням': 'Daily totals', 'По аккаунтам': 'By account', 'Сессий:': 'Sessions:',
      'По выбранным играм': 'By selected game', '· сессий:': '· sessions:', 'Локальное время — не начисленные часы Steam': 'Local time and Steam playtime',
      'Разбивка по играм показывает сессии, в которых игра была выбрана. Их время может пересекаться: не суммируйте его как время аккаунта. Официальные доступные минуты Steam находятся в разделе «Игры».': 'Game sessions can overlap. See Games for the playtime reported by Steam.',
      'История сессий': 'Session history', 'Открытые сессии показаны по последней сохранённой отметке': 'Open sessions show the last saved checkpoint.',
      'История появится после запуска локальной сессии. Если выбран фильтр, попробуйте другой период или все аккаунты.': 'Run a local session to see its history. Try a different period or all accounts.',
      'Последние 7 дней': 'Last 7 days', 'Все аккаунты': 'All accounts', 'Все изменения применяются одной кнопкой «Сохранить».': 'Select Save to apply your changes.',
      'Работа приложения': 'App behavior', 'При закрытии окна': 'When closing the window', 'Скрывать в трей': 'Minimize to tray',
      'Скрытие в трей оставляет приложение работающим. Выход безопасно завершает локальные сессии.': 'Minimizing to the tray keeps the app running. Quitting ends local sessions safely.',
      'Системные уведомления': 'System notifications', 'Уведомления об ошибках и важных изменениях состояния. Не используются вместо подтверждения Steam.': 'Receive alerts about errors and important status changes. Steam confirmations are separate.',
      'Сохранять сессии входа': 'Save login sessions', 'Сессии шифруются системным хранилищем. Пароль Steam не сохраняется; при отказе сохранённой сессии нужен новый вход.': 'The OS encrypts sessions. Steam passwords are never stored. Sign in again if a session expires.',
      'Внешний вид': 'Appearance', 'Монохромные поверхности, чёткие границы и спокойная ASCII-графика.': 'Monochrome surfaces, crisp borders and subtle ASCII graphics.',
      'Плотность фоновых поверхностей': 'Background opacity', 'Мягкость краёв поверхностей': 'Edge softness', 'Чётко': 'Sharp',
      'Предпросмотр поверхностей': 'Surface preview', 'Значения сохраняются для совместимости и влияют на предпросмотр этого блока.': 'These values are saved for compatibility and affect this preview.',
      'Полностью плотные поверхности': 'Opaque surfaces', 'Отключает прозрачность предпросмотра и повышает контраст границ.': 'Remove transparency and increase border contrast.',
      'Уменьшить движение': 'Reduce motion', 'Отключает переходы и вращение ASCII-креста. Системное предпочтение уменьшения движения также учитывается.': 'Disable transitions and ASCII cross rotation. System motion preferences also apply.',
      'Изменений нет.': 'No changes.', 'Отменить изменения': 'Discard changes', 'Сохранить': 'Save',
      'События приложения без паролей, токенов и секретов Guard.': 'App events exclude passwords, tokens and Guard secrets.', 'Экспорт': 'Export',
      'Уровень': 'Level', 'События': 'Events', '6 записей по выбранному фильтру': '6 matching entries', 'Информация': 'Info', 'Активность': 'Activity',
      'Подключение': 'Connection', 'Аккаунт подключён': 'Account connected', 'Все уровни': 'All levels',
      'Экспорт сохраняет все записи по выбранным фильтрам, а не только текущую страницу. Расположение файла выбирается в системном окне.': 'Export saves all matching entries. Choose a location in the system dialog.',
      'Необязательное подключение. Пароли хранятся только зашифрованными.': 'Proxy connections are optional. Stored passwords are encrypted.',
      'Добавить прокси': 'Add proxy', 'Доступен': 'Available', 'Задержка': 'Latency', 'Последняя проверка': 'Last checked',
      'Авторизация': 'Authentication', 'Не требуется': 'None required', 'Аккаунты:': 'Accounts:', 'Проверить': 'Check', 'Удалить': 'Remove',
      'Для удаления сначала отключите связанные аккаунты от Steam.': 'Disconnect linked accounts from Steam before removing this proxy.',
      'Назначить подключение': 'Assign connection', 'Изменение разрешено только для отключённых аккаунтов': 'Only disconnected accounts can change connections.',
      'Отключённый аккаунт': 'Disconnected account', 'Сначала отключите аккаунт от Steam и дождитесь остановки.': 'Disconnect from Steam and wait for the session to stop.',
      'Способ подключения': 'Connection method', 'Применить подключение': 'Apply connection', 'Выберите аккаунт': 'Select an account', 'Напрямую, без прокси': 'Direct, no proxy',
    }
    const english = value => labels[value] ?? value.replace(/(\d+) ч (\d+) мин/g, '$1 h $2 min').replace(/(\d+) дек\./g, '$1 Dec').replace(/(\d+) мс/g, '$1 ms').replace(/^Сессия начата:/, 'Session started:').replace(/^Данные от /, 'Updated ').replace(/сначала отключите$/, 'disconnect first')
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node; node = nodes.nextNode();) {
      if (!/[а-яё]/i.test(node.data)) continue
      const value = node.data.trim()
      node.data = node.data.replace(value, english(value))
    }
    for (const input of document.querySelectorAll('[placeholder]')) input.placeholder = english(input.placeholder)
  })
}

async function hours(browser, language) {
  const width = 1520
  const page = await openRenderer(browser, 'sainthours', language, 'dark', { width, height: 960 }, hoursFixture)
  await page.getByText('14:28:10', { exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { polling: 50 })
  await page.locator('video').evaluate(video => video.pause())
  for (const [index, screen] of ['accounts', 'games', 'statistics', 'settings', 'logs', 'proxies'].entries()) {
    await page.setViewportSize({ width, height: [960, 948, 926, 1260, 968, 1152][index] })
    await page.locator('nav button').nth(index).evaluate(el => el.click())
    await page.clock.runFor(90)
    if (screen === 'statistics') await page.locator('main svg[role="img"] rect').first().waitFor()
    if (language === 'en') await translateHours(page)
    if (screen === 'settings') {
      const save = page.getByRole('button', { name: /^(Сохранить|Save)$/ })
      const visible = await save.evaluate(button => {
        const { left, right, top, bottom } = button.getBoundingClientRect()
        return [top + 1, bottom - 1].every(y => button.contains(document.elementFromPoint((left + right) / 2, y)))
      })
      assert.ok(visible, `Settings: Save button is clipped (${language})`)
    }
    await capture(page, 'sainthours', screen, language)
  }
  await page.close()
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const [product, locale] = process.argv.slice(2)
  assert(!product || Object.hasOwn(builds, product), 'Expected saint-quests or sainthours')
  assert(!locale || ['ru', 'en'].includes(locale), 'Expected ru or en')
  for (const language of locale ? [locale] : ['ru', 'en']) {
    if (product !== 'sainthours') for (const theme of ['dark', 'light']) await quests(browser, language, theme)
    if (product !== 'saint-quests') await hours(browser, language)
  }
} finally {
  await browser.close()
}
