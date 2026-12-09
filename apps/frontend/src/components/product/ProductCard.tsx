import { ShoppingCart } from 'lucide-react';
import { Link } from 'react-router';
import type { Product } from '../../graphql/operations';
import { ProductArt } from '../ProductArt';
import { Button, cx } from '../ui';
import { ClaimedBar, LiveStockCounter, ProductBadges, SoldOutOverlay } from './live';
import { PriceBlock } from './PriceBlock';
import { useAddToCart } from './useAddToCart';

export function ProductCard({
  product,
  showClaimed = false,
  className,
}: {
  product: Product;
  showClaimed?: boolean;
  className?: string;
}) {
  const { add, blocked } = useAddToCart(product);
  return (
    <article
      className={cx(
        'relative flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-white shadow-card transition-shadow hover:shadow-lg',
        className,
      )}
      data-testid="product-card"
    >
      <Link
        to={`/p/${product.id}`}
        className="group flex flex-1 flex-col"
        aria-label={`${product.name}, view details`}
      >
        <div className="relative aspect-[4/3] overflow-hidden">
          <ProductArt
            imageKey={product.imageKey}
            alt={product.name}
            className="size-full transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute left-2 top-2">
            <ProductBadges product={product} />
          </div>
          {product.isSoldOut && <SoldOutOverlay />}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-3">
          <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-ink-900">
            {product.name}
          </h3>
          <PriceBlock product={product} />
          {showClaimed && <ClaimedBar product={product} />}
          <LiveStockCounter product={product} />
        </div>
      </Link>
      <div className="p-3 pt-0">
        <Button
          variant={blocked ? 'secondary' : 'primary'}
          className="w-full"
          disabled={!!blocked}
          onClick={add}
          aria-label={blocked ? `${blocked}: ${product.name}` : `Add ${product.name} to cart`}
        >
          <ShoppingCart aria-hidden className="size-4" />
          {blocked ?? 'Add to cart'}
        </Button>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-card">
      <div className="skeleton aspect-[4/3]" />
      <div className="space-y-2 p-3">
        <div className="skeleton h-4 w-3/4 rounded" />
        <div className="skeleton h-4 w-1/2 rounded" />
        <div className="skeleton h-6 w-2/3 rounded" />
        <div className="skeleton h-11 rounded-lg" />
      </div>
    </div>
  );
}
