export const variants = [
  { id: 'graphite', folder: '01-graphite', name: 'Graphite', subtitle: 'Графитовый', color: '#e1e1e3', ground: '#101113' },
  { id: 'frost', folder: '02-frost', name: 'Frost', subtitle: 'Матовое стекло', color: '#9ee6f2', ground: '#0b1216' },
  { id: 'editorial', folder: '03-editorial', name: 'Editorial', subtitle: 'Прямые углы', color: '#e7dfd0', ground: '#111110' },
  { id: 'industrial', folder: '04-industrial', name: 'Industrial', subtitle: 'Товары списком', color: '#e4b96b', ground: '#121311' },
  { id: 'bordeaux', folder: '05-bordeaux', name: 'Bordeaux', subtitle: 'Бордовый', color: '#e6b2bc', ground: '#170f13' },
  { id: 'sport', folder: '06-sport', name: 'Sport', subtitle: 'Контрастный', color: '#c6f36a', ground: '#0c0e0b' },
  { id: 'retro', folder: '07-retro', name: 'Retro', subtitle: 'Тёплая палитра', color: '#e8ba79', ground: '#17130f' },
  { id: 'forest', folder: '08-forest', name: 'Forest', subtitle: 'Тёмно-зелёный', color: '#b6c9a0', ground: '#101713' },
  { id: 'blueprint', folder: '09-blueprint', name: 'Blueprint', subtitle: 'Компактные карточки', color: '#90b8ed', ground: '#101317' },
  { id: 'atelier', folder: '10-atelier', name: 'Atelier', subtitle: 'Крупные карточки', color: '#dcc8a3', ground: '#131210' },
  { id: 'engine', folder: '22-engine', name: 'Engine Lab', subtitle: 'Сборка двигателя, тюнинг и стенд', kind: 'experience', color: '#75d7ea', ground: '#11161b' },
  { id: 'terrarium', folder: '21-terrarium', name: 'Террариум', subtitle: '', kind: 'experience', color: '#8a9c71', ground: '#202320' },
  { id: 'lock', folder: '19-lock', name: 'Lockpick', subtitle: 'Четыре замка и тактильные подсказки', kind: 'experience', color: '#c3a46c', ground: '#191916' },
  { id: 'drive', folder: '18-drive', name: 'Night Drive', subtitle: 'Парковка задним ходом и дрифт', kind: 'experience', color: '#d9ba79', ground: '#12171b' },
  { id: 'pixels', folder: '17-pixels', name: 'Pixel Stickers', subtitle: 'Пиксельный редактор со слоями', kind: 'experience', color: '#4d7764', ground: '#f2f3ef' },
  { id: 'lofi', folder: '13-lofi', name: 'Lo-fi Lab', subtitle: 'Секвенсор, генерация битов и WAV', kind: 'experience', color: '#62856d', ground: '#eae8e2' },
  { id: 'glitch', folder: '14-glitch', name: 'Glitch Studio', subtitle: 'RGB, VHS и обработка фотографий', kind: 'experience', color: '#cccccc', ground: '#eeeeec' },
  { id: 'aquarium', folder: '15-aquarium', name: 'Аквариум', subtitle: 'Живая стая, кормление и ночной свет', kind: 'experience', color: '#459c9d', ground: '#e7edeb' },
  { id: 'turntable', folder: '16-turntable', name: 'Turntable', subtitle: 'Две деки, скретч и сведение', kind: 'experience', color: '#d7b166', ground: '#171819' },
  { id: 'maze', folder: '20-maze', name: 'Туман', subtitle: 'Генератор лабиринтов со светом и метками', kind: 'experience', color: '#d1bb83', ground: '#101110' },
  { id: 'sand', folder: '12-sand', name: 'Falling Sand', subtitle: 'Песок, жидкости и цепные реакции', kind: 'experience', color: '#e6bf79', ground: '#131517' },
  { id: 'core', folder: '11-core', name: 'Взломщик ядра', subtitle: 'Кликер с дронами и прокачкой', kind: 'experience', color: '#71e9ed', ground: '#080d12' },
]

export const storeVariants = variants.filter(variant => variant.kind !== 'experience')
export const storeShowcase = {
  id: 'store', folder: 'store', name: 'Магазин',
  subtitle: 'Каталог, корзина, связь и профиль · 10 дизайнов',
  kind: 'store-showcase', color: '#e1e1e3', ground: '#101113',
}
const galleryExperiences = variants.filter(variant => variant.kind === 'experience')
export const galleryProjects = [
  ...galleryExperiences.filter(variant => ['engine', 'terrarium'].includes(variant.id)),
  storeShowcase,
  ...galleryExperiences.filter(variant => !['engine', 'terrarium', 'sand', 'core'].includes(variant.id)),
  ...galleryExperiences.filter(variant => ['sand', 'core'].includes(variant.id)),
]

export function variantUrl(variant, demo = true, name = 'Your name') {
  const query = new URLSearchParams()
  if (demo) query.set('demo', '1')
  if (variant.kind !== 'experience' && name && name !== 'Your name') query.set('name', name)
  return `/mini-apps/${variant.folder}/${query.size ? `?${query}` : ''}`
}
