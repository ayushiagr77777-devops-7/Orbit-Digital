import { useFlashOnChange } from '../../hooks/live';
import type { Product } from '../../graphql/operations';
import { Badge, ProgressBar, cx } from '../ui';

/** "12 left" that updates live. The number flashes briefly when it changes (feature #4). */
export function LiveStockCounter({
  product,
  className,
}: {
  product: Pick<Product, 'stock' | 'isSoldOut' | 'isLowStock'>;
  className?: string;
}) {
  const flash = useFlashOnChange(product.stock);
  if (product.isSoldOut)
    return <span className={cx('text-sm font-semibold text-danger-600', className)}>Sold out</span>;
  return (
    <span
      aria-live="polite"
      className={cx(
        'text-sm font-medium',
        product.isLowStock ? 'pulse-soft font-semibold text-danger-600' : 'text-ink-600',
        className,
      )}
    >
      {product.isLowStock ? 'Only ' : ''}
      <span className={cx('tabular-nums', flash && 'flash')}>{product.stock}</span> left
    </span>
  );
}

/** Doorbuster, low-stock warning and sold-out badges (feature #5). */
export function ProductBadges({
  product,
}: {
  product: Pick<Product, 'isDoorbuster' | 'isSoldOut' | 'isLowStock' | 'stock'>;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {product.isDoorbuster && <Badge tone="amber">Doorbuster</Badge>}
      {product.isSoldOut ? (
        <Badge tone="red">SOLD OUT</Badge>
      ) : (
        product.isLowStock && (
          <Badge tone="redSoft" className="pulse-soft">
            Only {product.stock} left
          </Badge>
        )
      )}
    </div>
  );
}

/** How much of the starting stock has been claimed. */
export function ClaimedBar({ product }: { product: Pick<Product, 'stock' | 'startingStock'> }) {
  const claimed =
    product.startingStock > 0
      ? ((product.startingStock - product.stock) / product.startingStock) * 100
      : 0;
  const rounded = Math.round(claimed);
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-medium">
        <span className="text-ink-600">Claimed</span>
        <span className="tabular-nums text-ink-900">{rounded}%</span>
      </div>
      <ProgressBar
        percent={claimed}
        tone={claimed >= 80 ? 'red' : claimed >= 50 ? 'amber' : 'blue'}
        label={`${rounded} percent claimed`}
      />
    </div>
  );
}

export function SoldOutOverlay() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-navy-900/55">
      <span className="-rotate-6 rounded-md border-2 border-white px-3 py-1 text-lg font-extrabold tracking-widest text-white">
        SOLD OUT
      </span>
    </div>
  );
}
