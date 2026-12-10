import { Heart, Plus } from 'lucide-react'
import { formatPrice, productImages } from '../data/catalog'
import type { Product } from '../data/catalog'
import { ProductMedia } from './ProductMedia'

export function ProductCard({ product, favorite, onFavorite, onOpen }: { product: Product; favorite: boolean; onFavorite: () => void; onOpen: () => void }) {
  return (
    <article className="product-card" data-testid={`product-${product.id}`}>
      <div className={`product-photo photo-${product.id}`}>
        <button className="photo-button" onClick={onOpen}>
          <ProductMedia image={productImages(product)[0] ?? ''} name={product.name} action={`Открыть ${product.name}`} />
        </button>
        {product.tag && <span className={`product-tag ${product.oldPrice ? 'tag-sale' : ''}`} data-localize={false}>{product.tag}</span>}
        <button className={`favorite-button glass ${favorite ? 'is-favorite' : ''}`} aria-label={`${favorite ? 'Убрать из избранного' : 'В избранное'}: ${product.name}`} aria-pressed={favorite} onClick={onFavorite}><Heart size={19} fill={favorite ? 'currentColor' : 'none'} /></button>
        <span className="photo-sizes" data-localize={false}>{product.sizes.filter(s => !product.unavailableSizes?.includes(s)).join(' · ')}</span>
      </div>
      <div className="product-info">
        <div className="product-heading"><button className="product-name" data-localize={false} onClick={onOpen}>{product.name}</button><div className="color-dots" role="img" aria-label={`Цветов: ${product.colors.length}`}>{product.colors.slice(0, 3).map(color => <i key={color.name} style={{ background: color.hex }} />)}</div></div>
        <p data-localize={false}>{product.subtitle}</p>
        <div className="product-bottom"><div className="price-group"><strong>{formatPrice(product.price)}</strong>{product.oldPrice && <del>{formatPrice(product.oldPrice)}</del>}</div><button className="add-button" aria-label={`Выбрать размер: ${product.name}`} onClick={onOpen}><Plus size={20} /></button></div>
      </div>
    </article>
  )
}
