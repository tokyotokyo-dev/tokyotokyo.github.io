import { useId, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Heart, Plus, Ruler, ShoppingBag } from 'lucide-react'
import { formatPrice, productImages } from '../data/catalog'
import type { Product } from '../data/catalog'
import { haptic } from '../lib/telegram'
import { ProductMedia } from './ProductMedia'
import { SizeGuideTable } from './SizeGuideTable'
import '../gallery.css'

export function ProductDetail({ product, favorite, onFavorite, onAdd, onAdded }: { product: Product; favorite: boolean; onFavorite: () => void; onAdd: (size: string, color: string, origin: HTMLElement | null) => boolean | string; onAdded: () => void }) {
  const [size, setSize] = useState('')
  const [color, setColor] = useState(product.colors[0].name)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState('')
  const [guide, setGuide] = useState(false)
  const guideId = useId()

  return <div className="product-detail">
    <ProductGallery key={`${product.id}:${JSON.stringify(productImages(product))}`} product={product} favorite={favorite} onFavorite={onFavorite} />
    <div className="detail-content">
      <h2 data-localize={false}>{product.name}</h2><p className="muted" data-localize={false}>{product.subtitle}</p>
      <div className="detail-price price-group"><strong>{formatPrice(product.price)}</strong>{product.oldPrice && <del>{formatPrice(product.oldPrice)}</del>}</div>
      <fieldset className="choice-group"><legend>Цвет <span data-localize={false}>{color}</span></legend><div className="color-options">{product.colors.map(c => <button key={c.name} data-localize={false} className={`color-option ${color === c.name ? 'selected' : ''}`} aria-label={c.name} aria-pressed={color === c.name} style={{ '--swatch': c.hex } as React.CSSProperties} onClick={() => { setColor(c.name); setAdded(false); haptic() }}><span />{color === c.name && <Check size={15} />}</button>)}</div></fieldset>
      <fieldset className="choice-group"><legend>Размер <button type="button" className="text-link size-guide-trigger" onClick={() => setGuide(!guide)} aria-expanded={guide} aria-controls={guideId}><Ruler size={15} aria-hidden="true" />Размерная сетка</button></legend><div className="size-options">{product.sizes.map(s => <button key={s} className={size === s ? 'selected' : ''} disabled={product.unavailableSizes?.includes(s)} aria-pressed={size === s} aria-label={`Размер ${s}${product.unavailableSizes?.includes(s) ? ', нет в наличии' : ''}`} onClick={() => { setSize(s); setError(''); setAdded(false); haptic() }}>{s}</button>)}</div></fieldset>
      <div className="size-guide product-size-guide" id={guideId} hidden={!guide}>{product.sizeGuide ? <SizeGuideTable guide={product.sizeGuide} /> : <p>Замеры для этой модели не указаны.</p>}<p>Зачёркнутых размеров нет в наличии.</p></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className={`primary-button detail-add ${added ? 'added' : ''}`} onClick={event => { if (!size) { setError('Выберите размер.'); return } const origin = event.currentTarget.closest('.product-detail')?.querySelector<HTMLElement>('.detail-photo') ?? null; const result = onAdd(size, color, origin); if (result === true) { setAdded(true); setError(''); onAdded() } else { setAdded(false); setError(typeof result === 'string' ? result : 'В корзине уже 10 товаров этого размера и цвета.') } }}>
        {added ? <><Check size={19} />Добавлено в корзину</> : <><ShoppingBag size={18} />Добавить в корзину<ArrowRight size={18} /></>}
      </button>
      <p className="detail-description" data-localize={false}>{product.description}</p>
      <details className="product-accordion"><summary>Состав<PlusIcon /></summary><p data-localize={product.composition.trim() ? false : undefined}>{product.composition.trim() || 'Состав не указан.'}</p></details>
      <div className="product-terms"><span>Доставка бесплатно</span><span>Оплата после примерки</span></div>
      <details className="product-accordion"><summary>Получение и примерка<PlusIcon /></summary><p>Бесплатная доставка по адресу или самовывоз с примеркой. Оплата после примерки.</p></details>
    </div>
  </div>
}

function ProductGallery({ product, favorite, onFavorite }: { product: Product; favorite: boolean; onFavorite: () => void }) {
  const images = productImages(product)
  const [active, setActive] = useState(0)
  const multiple = images.length > 1

  return <section className="detail-gallery" aria-label={`Фотографии: ${product.name}`}>
    <div className={`detail-photo photo-${product.id}`}>
      <ProductMedia key={images[active] ?? 'empty'} image={images[active] ?? ''} name={multiple ? `${product.name}, фото ${active + 1}` : product.name} eager />
      <button type="button" className={`favorite-button glass ${favorite ? 'is-favorite' : ''}`} onClick={onFavorite} aria-pressed={favorite} aria-label={favorite ? 'Убрать из избранного' : 'В избранное'}><Heart size={21} fill={favorite ? 'currentColor' : 'none'} /></button>
      {multiple && <div className="gallery-navigation">
        <button type="button" className="gallery-arrow glass glass-navigation" aria-label="Предыдущее фото" onClick={() => setActive(index => (index + images.length - 1) % images.length)}><ChevronLeft size={21} aria-hidden="true" /></button>
        <span className="gallery-counter" role="status" aria-live="polite" aria-atomic="true" aria-label={`Фото ${active + 1} из ${images.length}`}>{active + 1} / {images.length}</span>
        <button type="button" className="gallery-arrow glass glass-navigation" aria-label="Следующее фото" onClick={() => setActive(index => (index + 1) % images.length)}><ChevronRight size={21} aria-hidden="true" /></button>
      </div>}
    </div>
    {multiple && <div className="gallery-thumbnails" role="group" aria-label="Выбрать фотографию">
      {images.map((image, index) => <button type="button" key={`${image}:${index}`} className="gallery-thumbnail" aria-label={`Фото ${index + 1} из ${images.length}`} aria-pressed={active === index} onClick={() => setActive(index)}>
        <ProductMedia image={image} name="" />
      </button>)}
    </div>}
  </section>
}

function PlusIcon() { return <Plus className="accordion-plus" size={17} aria-hidden="true" /> }
