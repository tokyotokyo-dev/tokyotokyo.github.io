import { createRequire } from 'node:module'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { variants } from '../mini-apps/variants.mjs'
const require = createRequire(new URL('../base/package.json', import.meta.url))
const ts = require('typescript')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const selectedGroup = args.includes('--group') ? args[args.indexOf('--group') + 1] : null
const missingOnly = args.includes('--missing')
const json = args.includes('--json')
const normalize = text => text.trim().replace(/\s+/g, ' ')
async function sourceFiles(folder) {
  const entries = await readdir(resolve(root, folder), { withFileTypes: true })
  const results = await Promise.all(entries.map(entry => entry.isDirectory()
    ? sourceFiles(`${folder}/${entry.name}`)
    : /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [`${folder}/${entry.name}`] : []))
  return results.flat().sort()
}
const groups = [
  ...variants.filter(item => item.kind === 'experience').map(app => ({ id: app.id, folder: `mini-apps/${app.folder}` })),
  { id: 'store', folder: 'base/src' }, { id: 'store-demo', folder: 'mini-apps/store' },
  { id: 'gallery', folder: 'gallery' },
]
let translate = text => text
if (missingOnly || args.includes('--check')) {
  const esbuild = require('esbuild')
  const result = await esbuild.build({ entryPoints: [resolve(root, 'mini-apps/shared/translations.ts')], bundle: true, write: false, format: 'esm', platform: 'node' })
  const { english, translateEnglish } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
  translate = (text, pathname) => translateEnglish(text, pathname)
  if (args.includes('--check')) {
    const cases = [
      ['Лазер: улучшить за 45 бит', 'Laser: upgrade for 45 bits'],
      ['Дроны: улучшить за 1 250 бит', 'Drones: upgrade for 1 250 bits'],
      ['Критический удар: максимальный уровень', 'Critical hit: maximum level'],
      ['45 бит', '45 bits'], ['Слой разрушен · +45 бит', 'Layer broken · +45 bits'],
      ['Удалить цвет 1', 'Delete color 1'], ['Удалить фото 2', 'Delete photo 2'], ['Удалить замер 2', 'Delete measurement 2'],
      ['1 пара · 2 пары · 5 пар', '1 pair · 2 pairs · 5 pairs'],
      ['1 товар · 2 товара · 5 товаров', '1 item · 2 items · 5 items'],
      ['1 куртка · 2 куртки · 5 курток', '1 jacket · 2 jackets · 5 jackets'],
      ['Товар «Настройки» сохранён.', 'Product “Настройки” saved.'],
      ['Товар «Falling Sand» удалён.', 'Product “Falling Sand” deleted.'],
      ['Настройки, открыть каталог', 'Настройки, open catalog'], ['Название: Профиль', 'Name: Профиль'],
      ['Редактировать «Магазин»', 'Edit “Магазин”'], ['Удалить категорию «Летняя»', 'Delete category “Летняя”'],
      ['Поднять «Зимняя»', 'Move “Зимняя” up'], ['Замер Длина рукава для размера Свой размер', 'Measurement Длина рукава for size Свой размер'],
      ['Код ANYCODE сохранён. Расчёт скидки доступен в корзине.', 'Code ANYCODE saved. Calculate the discount in the cart.'],
      ['Сортировка товаров: Сначала дешевле', 'Product sorting: Price: low to high'],
      ['Контакт 2: Телефон', 'Contact 2: Phone'], ['Размер 42, нет в наличии', 'Size 42, unavailable'],
      ['Фото 2 из 10', 'Photo 2 of 10'], ['Заказ № 12 оформлен', 'Order #12 placed'],
      ['Изменения сохранены, но витрина не обновилась. Не удалось загрузить каталог. Повторите попытку.', 'Changes saved, but the storefront did not refresh. Could not load the catalog. Try again.'],
      ['Замок 1 открыт. Перейдите к следующему.', 'Lock 1 open. Move on to the next lock.'],
      ['Замок 4 открыт. Все четыре замка открыты.', 'Lock 4 open. All four locks are open.'],
      ['Замок 2. Средний допуск.', 'Lock 2. Medium tolerance.'],
      ['Игровое поле: У причала. Управление WASD или стрелками, пробел — тормоз.', 'Game field: At the dock. Use WASD or arrows; Space: brake.'],
      ['Проверьте поля товара: price.', 'Check product fields: price.'],
      ['Не удалось выполнить запрос (503). Повторите попытку.', 'The request failed (503). Try again.'],
      ['Удалить продукт с  пробелами', 'Delete продукт с  пробелами'],
      ['Товар «Моё   имя» сохранён.', 'Product “Моё   имя” saved.'],
      ['Повторить', 'Redo', '/mini-apps/17-pixels/'], ['Повторить', 'Retry', '/mini-apps/store/'],
      ['Малый', 'Snare', '/mini-apps/13-lofi/'], ['Малый', 'Small', '/mini-apps/20-maze/'],
      ['Kick, шаг 4', 'Kick, step 4', '/mini-apps/13-lofi/'],
      ['Сцена «Песочные часы» загружена', 'Scene "Hourglass" loaded'],
      ['Открыт шаблон «Кот». Предыдущий рисунок можно вернуть отменой', 'Template "Cat" opened. Undo restores the previous drawing'],
      ['Скрыть слой Моё имя', 'Hide layer Моё имя'], ['Скретч A: вращайте диск или нажимайте стрелки', 'Scratch A: turn the record or use the arrow keys'],
      ['Малый, шаг 3', 'Snare, step 3', '/mini-apps/13-lofi/'],
    ]
    for (const [source, expected, pathname] of cases) assert.equal(translate(source, pathname), expected, source)
    const invalid = Object.entries(english).filter(([, value]) => /[а-яё]/i.test(value))
    assert.deepEqual(invalid, [], 'English dictionary values must not contain Russian interface copy')
    const values = new Map([['portfolio:locale', 'en'], ['portfolio:appearance', 'light']])
    const events = new Map()
    globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
    globalThis.location = { pathname: '/mini-apps/store/' }
    globalThis.document = { title: 'Моё   имя — магазин', documentElement: { dataset: {}, style: {}, lang: '' }, querySelector: () => null }
    globalThis.window = { addEventListener: (name, callback) => events.set(name, callback) }
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {} })
    globalThis.requestAnimationFrame = () => 0
    const runtimeResult = await esbuild.build({
      stdin: { contents: "export { t } from './mini-apps/shared/preferences'; export { localizeProps, Fragment, jsx } from './mini-apps/shared/localized/jsx-runtime'", resolveDir: root },
      alias: { react: resolve(root, 'base/node_modules/react'), 'lucide-react': resolve(root, 'base/node_modules/lucide-react') },
      bundle: true, write: false, format: 'esm', platform: 'node', loader: { '.css': 'empty' },
    })
    const runtime = await import(`data:text/javascript;base64,${Buffer.from(runtimeResult.outputFiles[0].text).toString('base64')}`)
    const sourceProps = { children: ['Каталог', 4, ['Корзина']], title: 'Настройки', value: 'Каталог', 'aria-label': 'Название магазина' }
    const localizedProps = runtime.localizeProps('button', sourceProps)
    assert.deepEqual(localizedProps.children, ['Catalog', 4, ['Cart']])
    assert.equal(localizedProps.title, 'Settings')
    assert.equal(localizedProps['aria-label'], 'Store name')
    assert.equal(localizedProps.value, 'Каталог')
    assert.deepEqual(sourceProps.children, ['Каталог', 4, ['Корзина']])
    assert.equal(sourceProps.title, 'Настройки')
    for (const marker of [{ 'data-localize': false }, { 'data-localize': 'false' }, { translate: 'no' }]) {
      const userProps = { ...marker, children: 'Магазин', 'aria-label': 'Магазин', value: 'Магазин' }
      assert.equal(runtime.localizeProps('span', userProps), userProps)
    }
    assert.equal(runtime.localizeProps(runtime.Fragment, { children: 'Сохранено' }).children, 'Saved')
    assert.equal(runtime.t('Моё\n  имя'), 'Моё\n  имя')
    assert.equal(runtime.t('  Товар «Моё   имя» сохранён.  '), '  Product “Моё   имя” saved.  ')
    assert.equal(document.documentElement.style.colorScheme, 'dark')
    assert.equal(document.title, 'Моё   имя: store')
    location.pathname = '/'
    document.documentElement.dataset.appearanceLock = 'dark'
    events.get('storage')({ key: 'portfolio:appearance' })
    assert.equal(document.documentElement.dataset.appearance, undefined)
    assert.equal(document.documentElement.style.colorScheme, 'dark')
    delete document.documentElement.dataset.appearanceLock
    document.documentElement.dataset.style = 'graphite'
    events.get('storage')({ key: 'portfolio:appearance' })
    assert.equal(document.documentElement.style.colorScheme, 'dark')
    delete document.documentElement.dataset.style
    location.pathname = '/mini-apps/15-aquarium/'
    events.get('storage')({ key: 'portfolio:appearance' })
    assert.equal(document.documentElement.dataset.appearance, 'light')
    values.set('portfolio:locale', 'ru')
    location.pathname = '/mini-apps/store/view/'
    events.get('storage')({ key: 'portfolio:locale' })
    assert.equal(document.title, 'Моё   имя — магазин')
    assert.equal(runtime.t('  Контакты\n  магазина  '), '  Контакты\n  магазина  ')
    assert.equal(runtime.t('Mini-apps'), 'Мини-приложения')
    assert.equal(runtime.t('Core Products'), 'Основные продукты')
    assert.equal(runtime.t('Roblox Scripts'), 'Скрипты Roblox')
    assert.equal(runtime.t('Tg bots'), 'Telegram-боты')
    assert.equal(runtime.t('Other projects'), 'Другие проекты')
    assert.equal(document.documentElement.lang, 'ru')
    console.log(JSON.stringify({ status: 'pass', dictionaryEntries: Object.keys(english).length, templateAssertions: cases.length, runtimeAssertions: 26 }))
    process.exit(0)
  }
}
const inventory = []
for (const app of groups.filter(group => !selectedGroup || group.id === selectedGroup)) {
  const strings = new Map()
  for (const path of await sourceFiles(app.folder)) {
    const source = ts.createSourceFile(path, await readFile(resolve(root, path), 'utf8'), ts.ScriptTarget.Latest, true)
    const record = (node, text, kind) => {
      text = normalize(text)
      if (!/[а-яё]/i.test(text)) return
      if (missingOnly && !/[а-яё]/i.test(translate(text))) return
      const position = source.getLineAndCharacterOfPosition(node.getStart(source))
      const references = strings.get(text) ?? []
      references.push({ file: relative(root, resolve(root, path)).replaceAll('\\', '/'), line: position.line + 1, kind })
      strings.set(text, references)
    }
    const visit = node => {
      if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) {
        record(node, node.text, ts.isJsxText(node) ? 'jsx' : 'literal')
      } else if (ts.isTemplateExpression(node)) {
        const template = node.head.text + node.templateSpans.map(span => '${' + span.expression.getText(source) + '}' + span.literal.text).join('')
        record(node, template, 'template')
      } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        record(node, node.text, 'template-fragment')
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  inventory.push({ id: app.id, count: strings.size, strings: [...strings].map(([text, references]) => ({ text, references })) })
}
if (json) console.log(JSON.stringify(inventory, null, 2))
else for (const app of inventory) console.log(`\n${app.id} (${app.count})\n${JSON.stringify(app.strings.map(item => item.text), null, 2)}`)
