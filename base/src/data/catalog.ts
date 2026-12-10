export type Category = string
export type ProductSizeGuide = {
  columns: string[]
  rows: { size: string; values: string[] }[]
  note?: string
}

export type Product = {
  id: string
  name: string
  subtitle: string
  category: Category
  image: string
  images?: string[]
  price: number
  oldPrice?: number
  tag?: string
  sizes: string[]
  sizeGuide?: ProductSizeGuide
  unavailableSizes?: string[]
  colors: { name: string; hex: string }[]
  composition: string
  description: string
  isNew?: boolean
}

export const MAX_PRODUCT_IMAGES = 10

export function productImages(product: Pick<Product, 'image' | 'images'>): string[] {
  return product.images ?? (product.image ? [product.image] : [])
}

// Демонстрационный каталог: цены, размеры и наличие условные.
// Фото загружаются через админку; image: '' означает отсутствие фото. См. docs/ASSETS.md.
export const products: Product[] = [
  { id: 'winter-boots', name: 'Ботинки Arctic', subtitle: 'Зимние · Чёрный', category: 'Зимняя', image: '', price: 8990, tag: 'Новинка', isNew: true, sizes: ['36', '37', '38', '39', '40', '41', '42', '43', '44'], unavailableSizes: ['36'], colors: [{ name: 'Чёрный', hex: '#252525' }], composition: '', description: 'Высокие зимние ботинки на шнуровке с утеплённой подкладкой.' },
  { id: 'winter-trek', name: 'Ботинки Trek', subtitle: 'Зимние · Коричневый', category: 'Зимняя', image: '', price: 7490, colors: [{ name: 'Коричневый', hex: '#755746' }], sizes: ['38', '39', '40', '41', '42', '43', '44', '45'], composition: '', description: 'Зимние ботинки с рельефной подошвой и высокой шнуровкой.' },
  { id: 'winter-sneakers', name: 'Кроссовки Winter', subtitle: 'Зимние · Серый', category: 'Зимняя', image: '', price: 9990, oldPrice: 11990, tag: '−17%', colors: [{ name: 'Серый', hex: '#85858e' }], sizes: ['37', '38', '39', '40', '41', '42', '43', '44'], composition: '', description: 'Зимние кроссовки с утеплённой подкладкой.' },
  { id: 'winter-city', name: 'Ботинки City', subtitle: 'Зимние · 2 цвета', category: 'Зимняя', image: '', price: 6490, colors: [{ name: 'Чёрный', hex: '#28272c' }, { name: 'Бежевый', hex: '#b6a58f' }], sizes: ['36', '37', '38', '39', '40', '41', '42'], unavailableSizes: ['37'], composition: '', description: 'Зимние ботинки с боковой молнией. Два цвета.' },
  { id: 'summer-sneakers', name: 'Кроссовки Air', subtitle: 'Летние · Белый', category: 'Летняя', image: '', price: 5990, tag: 'Новинка', isNew: true, colors: [{ name: 'Белый', hex: '#efedf2' }], sizes: ['36', '37', '38', '39', '40', '41', '42', '43', '44'], composition: '', description: 'Летние кроссовки с сетчатыми вставками и шнуровкой.' },
  { id: 'summer-daily', name: 'Кеды Daily', subtitle: 'Летние · Серый', category: 'Летняя', image: '', price: 4990, colors: [{ name: 'Серый', hex: '#aaa7b2' }], sizes: ['36', '37', '38', '39', '40', '41', '42', '43'], composition: '', description: 'Низкие летние кеды на шнуровке.' },
  { id: 'summer-loafers', name: 'Лоферы Classic', subtitle: 'Летние · Чёрный', category: 'Летняя', image: '', price: 6990, colors: [{ name: 'Чёрный', hex: '#27242d' }], sizes: ['36', '37', '38', '39', '40', '41', '42', '43'], composition: '', description: 'Летние лоферы без шнуровки.' },
  { id: 'summer-sandals', name: 'Сандалии Move', subtitle: 'Летние · Бежевый', category: 'Летняя', image: '', price: 3990, oldPrice: 4990, tag: '−20%', colors: [{ name: 'Бежевый', hex: '#c4b39c' }], sizes: ['36', '37', '38', '39', '40', '41', '42'], unavailableSizes: ['36'], composition: '', description: 'Летние сандалии с регулируемыми ремешками.' },
]

// Display decimal prices in kopecks, matching quoteOrder's per-unit rounding.
export const formatPrice = (value: number) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value)} ₽`

export type CartItem = { productId: string; size: string; color: string; quantity: number }
export const cartKey = (item: Pick<CartItem, 'productId' | 'size' | 'color'>) => JSON.stringify([item.productId, item.size, item.color])
