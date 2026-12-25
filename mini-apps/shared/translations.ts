import coreSand from './locales/core-sand'
import lofiGlitch from './locales/lofi-glitch'
import aquariumTurntable from './locales/aquarium-turntable'
import pixels from './locales/pixels'
import driveLock from './locales/drive-lock'
import maze from './locales/maze'
import storeCustomer from './locales/store-customer'
import storeAdmin from './locales/store-admin'
import storeSettings from './locales/store-settings'
import storeErrors from './locales/store-errors'
import interfaceFragments from './locales/interface-fragments'
import storeServerErrors from './locales/store-server-errors'

export const english: Record<string, string> = {
  ...coreSand, ...lofiGlitch, ...aquariumTurntable, ...pixels, ...driveLock, ...maze,
  ...storeCustomer, ...storeAdmin, ...storeSettings, ...storeErrors,
  ...interfaceFragments,
  ...storeServerErrors,
  'Язык и тема': 'Language and appearance',
  'Включить светлую тему': 'Switch to light theme', 'Включить тёмную тему': 'Switch to dark theme',
  'Приостановить вращение креста': 'Pause cross rotation', 'Возобновить вращение креста': 'Resume cross rotation',
  'Декоративный фон с вращающимся крестом': 'Decorative rotating cross background',
  'Обо мне': 'About me', 'Стек': 'Stack', 'Что я делаю': 'What I do', 'Мои соцсети': 'My social profiles',
  'Разделы портфолио': 'Portfolio sections', 'Портфолио проектов': 'Project portfolio',
  'К проектам': 'Skip to projects', 'К магазину': 'Skip to store',
  'Работы в этом разделе пока не добавлены.': 'No projects have been added to this section yet.',
   'Открыть Mini-apps': 'Open Mini-apps', 'Открыть мини-приложения': 'Open Mini-apps', 'Наверх': 'Back to top', 'В галерею': 'Back to gallery', 'Галерея': 'Gallery',
  'Магазин': 'Store', 'Взломщик ядра': 'Core Breaker', 'Аквариум': 'Aquarium', 'Туман': 'Fog Maze', 'Террариум': 'Terrarium', 'Tg bots': 'Telegram bots',
  'Каталог, корзина, связь и профиль · 10 дизайнов': 'Catalog, cart, contact and profile · 10 designs',
  'Кликер с дронами и прокачкой': 'Clicker with drones and upgrades',
  'Песок, жидкости и цепные реакции': 'Sand, liquids and chain reactions',
  'Секвенсор, генерация битов и WAV': 'Sequencer, beat generation and WAV export',
  'RGB, VHS и обработка фотографий': 'RGB, VHS and photo processing',
  'Живая стая, кормление и ночной свет': 'Live shoal, feeding and night lighting',
  'Две деки, скретч и сведение': 'Two decks, scratching and mixing',
  'Пиксельный редактор со слоями': 'Pixel editor with layers',
  'Парковка задним ходом и дрифт': 'Reverse parking and drifting',
  'Четыре замка и тактильные подсказки': 'Four locks and haptic feedback',
  'Генератор лабиринтов со светом и метками': 'Maze generator with light and markers',
  'Геккон, кормление и опрыскивание': 'Gecko, feeding and misting',
  '3D-модели Blender, экспорт GLB и сцена на Three.js/WebGL. Стая, кормление и ночной свет.': 'Blender 3D models, GLB export and a Three.js/WebGL scene. Shoal, feeding and night lighting.',
  'Ручные 3D-модели в Blender, экспорт GLB и сцена на Three.js/WebGL. Геккон, кормление и опрыскивание.': 'Hand-authored 3D models in Blender, GLB export and a Three.js/WebGL scene. Gecko, feeding and misting.',
  'Сборка двигателя, тюнинг и стенд': 'Engine builds, tuning and dyno testing',
  'Пауза': 'Pause', 'Продолжить': 'Resume', 'Заново': 'Restart', 'Начать заново': 'Start over',
  'Сбросить': 'Reset', 'Сброс': 'Reset', 'Отмена': 'Cancel', 'Управление': 'Controls',
  'Выключить звук': 'Mute sound', 'Включить звук': 'Enable sound', 'Время': 'Time',
  'Как играть': 'How to play', 'Сохранено': 'Saved', 'Ссылка': 'Link', 'Копировать': 'Copy',
  'Ссылка скопирована': 'Link copied', 'Ещё раз': 'Again', 'Настройки': 'Settings',
  'Дизайны магазина': 'Store designs', 'Название сброшено': 'Name reset', 'Вернуться в Mini-apps': 'Back to Mini-apps',
  'Дизайн': 'Design', 'Название магазина': 'Store name', 'Применить': 'Apply', 'Режим магазина': 'Store mode',
  'Админка': 'Admin', 'Покупатель': 'Customer', 'Демо · данные сохраняются в этом браузере': 'Demo · data is saved in this browser',
  'Рабочий магазин': 'Interactive store', 'Магазин: каталог, корзина, связь и профиль': 'Store: catalog, cart, contact and profile',
  'Название:': 'Name:', 'Дизайн:': 'Design:', 'Пример': 'Preview', 'Повторить': 'Retry',
}

type Template = [pattern: RegExp, replacement: string, localizedCaptures?: number[]]
const storeTemplates: Template[] = [
  [/^Заказ № (.+) отмечен полученным и оплаченным после примерки\.$/, 'Order #$1 marked received and paid after fitting.'],
  [/^Заказ № (.+) возвращён в новые и исключён из суммы покупок\.$/, 'Order #$1 marked as new and excluded from the purchase total.'],
  [/^Заказ № (.+) оформлен$/, 'Order #$1 placed'],
  [/^(.+), открыть каталог$/, '$1, open catalog'], [/^(.+) — магазин$/, '$1: store'],
  [/^Товар «(.+)» сохранён\.$/, 'Product “$1” saved.'], [/^Товар «(.+)» удалён\.$/, 'Product “$1” deleted.'],
  [/^Редактировать «(.+)»$/, 'Edit “$1”'], [/^Подтверждение удаления «(.+)»$/, 'Confirm deletion of “$1”'],
  [/^Удалить «(.+)»$/, 'Delete “$1”'], [/^Удалить недоступную позицию: (.+)$/, 'Remove unavailable item: $1'],
  [/^Уменьшить количество: (.+)$/, 'Decrease quantity: $1'], [/^Увеличить количество: (.+)$/, 'Increase quantity: $1'],
  [/^Удалить (фото|цвет|замер|уровень|вопрос|контакт) (.+)$/, 'Delete $1 $2', [1]],
  [/^Удалить категорию «(.+)»$/, 'Delete category “$1”'],
  [/^Фото: (.+)$/, 'Photo: $1'], [/^Сделать фото (\d+) обложкой$/, 'Use photo $1 as cover'],
  [/^Переместить фото (\d+) раньше$/, 'Move photo $1 earlier'], [/^Переместить фото (\d+) позже$/, 'Move photo $1 later'],
  [/^Выбрать оттенок цвета (\d+)$/, 'Choose shade for color $1'],
  [/^Администратор (\d+) добавлен\.$/, 'Administrator $1 added.'], [/^Доступ для (\d+) уже выдан\.$/, 'Access has already been granted to $1.'],
  [/^Код (.+) сохранён\. Расчёт скидки доступен в корзине\.$/, 'Code $1 saved. Calculate the discount in the cart.'],
  [/^Код (.+) сохранён\.$/, 'Code $1 saved.'], [/^Изменить код (.+)$/, 'Edit code $1'],
  [/^Лимит не может быть меньше числа активаций: (.+)\.$/, 'The limit cannot be below the activation count: $1.'],
  [/^Повторить: (Подтвердить оплату|Вернуть в новые)$/, 'Retry: $1', [1]],
  [/^(Убрать из избранного|В избранное): (.+)$/, '$1: $2', [1]],
  [/^Цветов: (\d+)$/, 'Colors: $1'], [/^Выбрать размер: (.+)$/, 'Choose size: $1'],
  [/^Размер (.+), нет в наличии$/, 'Size $1, unavailable'], [/^Размер (.+)$/, 'Size $1'],
  [/^Фотографии: (.+)$/, 'Photos: $1'], [/^(.+), фото (\d+)$/, '$1, photo $2'],
  [/^Фото (\d+) из (\d+)$/, 'Photo $1 of $2'], [/^Приглашено: ([\d\s,\.]+)$/, 'Invited: $1'],
  [/^Замер (.+) для размера (.+)$/, 'Measurement $1 for size $2'], [/^Замер (\d+)$/, 'Measurement $1'],
  [/^Сортировка товаров: (.+)$/, 'Product sorting: $1', [1]],
  [/^Прогресс до уровня (.+)$/, 'Progress to level $1'],
  [/^«(.+)»: позиция (\d+) из (\d+)\.$/, '“$1”: position $2 of $3.'],
  [/^Поднять «(.+)»$/, 'Move “$1” up'], [/^Опустить «(.+)»$/, 'Move “$1” down'],
  [/^Пример счёта: (.+)$/, 'Count example: $1'],
  [/^Тип контакта (\d+)$/, 'Contact type $1'], [/^Контакт (\d+): (Telegram @username|Телефон)$/, 'Contact $1: $2', [2]],
  [/^Не удалось выполнить запрос \((\d+)\)\. Повторите попытку\.$/, 'The request failed ($1). Try again.'],
  [/^· до (.+)$/, '· up to $1'], [/^· уровень (.+)$/, '· level $1'], [/^· код (.+)$/, '· code $1'],
  [/^уровень (.+)$/, 'level $1'], [/^код (.+)$/, 'code $1'],
  [/^1 (товар|штука)$/, '1 item'], [/^(\d+) (товар|товара|товаров|штука|штуки|штук)$/, '$1 items'],
  [/^1 пара$/, '1 pair'], [/^(\d+) (пара|пары|пар)$/, '$1 pairs'],
  [/^1 куртка$/, '1 jacket'], [/^(\d+) (куртка|куртки|курток)$/, '$1 jackets'],
  [/^Название: (.+)$/, 'Name: $1'], [/^Дизайн: (.+)$/, 'Design: $1'],
  [/^Категория «(.+)» уже изменена\. Обновите настройки магазина\.$/, 'Category “$1” has changed. Refresh store settings.'],
  [/^Добавьте категорию «(.+)» в итоговый список\.$/, 'Add category “$1” to the final list.'],
  [/^Нельзя удалить категорию с товарами: (.+)\. Сначала удалите товары или перенесите их в другую категорию\.$/, 'Cannot delete a category containing products: $1. Delete the products or move them to another category first.'],
  [/^Проверьте (поля товара|данные заказа|настройки магазина): (.+)\.$/, 'Check $1: $2.', [1]],
  [/^Проверьте дистрибьюторский код: (.+)\. Код должен содержать от 3 до 32 латинских букв, цифр, дефисов или подчёркиваний\.$/, 'Check the distributor code: $1. Use 3 to 32 Latin letters, numbers, hyphens or underscores.'],
  [/^Удалить (.+)$/, 'Delete $1'],
]
const templates: Template[] = [
  [/^(\d+) проектов$/, '$1 projects'],
  [/^Открыть (.+)$/, 'Open $1'], [/^Пример (.+)$/, '$1 preview', [1]],
  [/^Слой разрушен · \+(.+) бит$/, 'Layer broken · +$1 bits'],
  [/^([+\d.,\s]+) бит$/, '$1 bits'],
  [/^(.+) урона каждые 0,85 с$/, '$1 damage every 0.85 s'],
  [/^Броня (\d)$/, 'Armor $1'],
  [/^(.+): максимальный уровень$/, '$1: maximum level', [1]],
  [/^(.+): улучшить за (.+) бит$/, '$1: upgrade for $2 bits', [1]],
  [/^Сцена «(.+)» загружена$/, 'Scene "$1" loaded', [1]],
  [/^(.+): 16 шагов$/, '$1: 16 steps', [1]], [/^(.+), шаг (\d+)$/, '$1, step $2', [1]],
  [/^Громкость (.+)$/, '$1 volume', [1]], [/^Скачать (PNG|JPEG)$/, 'Download $1'],
  [/^Дека ([AB])$/, 'Deck $1'], [/^Скорость ([AB])$/, 'Speed $1'], [/^Волна аудио ([AB])$/, 'Audio waveform $1'],
  [/^(\d+) BPM · 4 такта$/, '$1 BPM · 4 bars'],
  [/^Позиция ([AB])$/, 'Position $1'], [/^Время (.+)$/, 'Time $1'],
  [/^Скретч ([AB]): вращайте диск или нажимайте стрелки$/, 'Scratch $1: turn the record or use the arrow keys'],
  [/^В начало ([AB])$/, 'Cue $1'], [/^Играть ([AB])$/, 'Play $1'], [/^Пауза ([AB])$/, 'Pause $1'],
  [/^Сбросить pitch ([AB])$/, 'Reset pitch $1'], [/^Сбросить фильтр ([AB])$/, 'Reset filter $1'],
  [/^Загрузить аудио ([AB])$/, 'Upload audio $1'], [/^Своё аудио ([AB])$/, 'Your audio $1'],
  [/^Вернуть встроенный loop ([AB])$/, 'Restore built-in loop $1'], [/^Сэмпл (.+)$/, 'Sample $1'],
  [/^(Скрыть|Показать) слой (.+)$/, '$1 layer $2', [1]], [/^Слой (\d+)$/, 'Layer $1'],
  [/^Выбрать слой (.+)$/, 'Select layer $1'], [/^Миниатюра слоя (.+)$/, 'Layer thumbnail $1'],
  [/^(Карандаш|Ластик|Пипетка) · ([BEI])$/, '$1 · $2', [1]], [/^Заливка активного слоя · G$/, 'Fill active layer · G'],
  [/^Открыт шаблон «(.+)»\. Предыдущий рисунок можно вернуть отменой$/, 'Template "$1" opened. Undo restores the previous drawing', [1]],
  [/^Выбран цвет (.+)$/, 'Selected color $1'], [/^Цвет (.+)$/, 'Color $1'],
  [/^(.+) готов к скачиванию$/, '$1 ready to download'],
  [/^(Kick|Snare|Hi-hat|Perc|Bass|Keys), шаг (\d+)$/, '$1, step $2'],
  [/^Прозрачный (.+) готов$/, 'Transparent $1 ready'],
  [/^Занос ×(.+)$/, 'Drift ×$1'], [/^(.+) очков$/, '$1 points'],
  [/^(\d+) процентов$/, '$1 percent'], [/^Очки (\d+)$/, 'Points $1'], [/^Точность (\d+) процентов$/, 'Accuracy $1 percent'],
  [/^([Мм]алый|[Сс]редний|[Бб]ольшой) лабиринт — около (\d+) мин\. Без ограничения времени\.$/, '$1 maze: about $2 min. No time limit.', [1]],
  [/^Стрелка оставлена: (.+)\.$/, 'Arrow placed: $1.', [1]],
  [/^(.+) \/ 4 участков · по ходу стрелок$/, '$1 / 4 sections · follow the arrows'],
  [/^(.+)% точности · (.+) · удары: (\d+)$/, '$1% accuracy · $2 · hits: $3'],
  [/^(.+) очков · удары: (\d+)$/, '$1 points · hits: $2'],
  [/^Игровое поле: (.+)\. Управление WASD или стрелками, пробел(?: —|:) (тормоз|ручник)\.$/, 'Game field: $1. Use WASD or arrows; Space: $2.', [1, 2]],
  [/^Замок (\d+) открыт\.(?: (Перейдите к следующему\.|Все четыре замка открыты\.))?$/, 'Lock $1 open. $2', [2]],
  [/^Замок (\d+) открыт$/, 'Lock $1 open'],
  [/^Замок (\d+)\. (.+)\.$/, 'Lock $1. $2.', [2]],
]
const allTemplates = [...storeTemplates, ...templates]
export function translateEnglish(text: string, pathname = ''): string {
  if (/\/17-pixels\//.test(pathname) && text === 'Повторить') return 'Redo'
  if (/\/13-lofi\//.test(pathname) && text === 'Малый') return 'Snare'
  const key = text.replace(/\s+/g, ' ')
  if (Object.hasOwn(english, key)) return english[key]
  if (!/[а-яё]/i.test(text)) return text
  if (/^(?:\d+ (?:товар|товара|товаров|пара|пары|пар|штука|штуки|штук|куртка|куртки|курток))(?: · \d+ (?:товар|товара|товаров|пара|пары|пар|штука|штуки|штук|куртка|куртки|курток))+$/.test(text)) return text.split(' · ').map(part => translateEnglish(part, pathname)).join(' · ')
  const savedChanges = /^Изменения сохранены, но витрина не обновилась\. (.+)$/.exec(text)
  if (savedChanges) return `Changes saved, but the storefront did not refresh. ${translateEnglish(savedChanges[1], pathname)}`
  for (const [pattern, replacement, localizedCaptures = []] of allTemplates) {
    const match = text.match(pattern)
    if (match) return replacement.replace(/\$(\d+)/g, (_, index: string) => {
      const value = match[Number(index)] ?? ''
      return localizedCaptures.includes(Number(index)) ? translateEnglish(value, pathname) : value
    }).trimEnd()
  }
  return text
}
