import type { Product } from '../../graphql/operations';
import { emiPerMonth, formatPaise, savingsPaise } from '../../lib/money';
import { Badge, cx } from '../ui';

export function PriceBlock({
  product,
  size = 'md',
  showEmi = true,
}: {
  product: Pick<Product, 'mrp' | 'currentPrice' | 'discountPercent'>;
  size?: 'md' | 'lg';
  showEmi?: boolean;
}) {
  const onSale = product.currentPrice < product.mrp;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cx(
            'font-bold tabular-nums text-ink-900',
            size === 'lg' ? 'text-3xl' : 'text-xl',
          )}
        >
          {formatPaise(product.currentPrice)}
        </span>
        {onSale && (
          <>
            <s className="text-sm tabular-nums text-ink-600">
              <span className="sr-only">MRP </span>
              {formatPaise(product.mrp)}
            </s>
            <Badge tone="green">{product.discountPercent}% off</Badge>
          </>
        )}
      </div>
      <p className="mt-0.5 text-xs text-ink-600">Inclusive of all taxes</p>
      {onSale && size === 'lg' && (
        <p className="mt-1 text-sm font-semibold text-success-700">
          You save {formatPaise(savingsPaise(product.mrp, product.currentPrice))}
        </p>
      )}
      {showEmi && (
        <p className="mt-0.5 text-xs text-ink-600">
          EMI from {formatPaise(emiPerMonth(product.currentPrice))}/month
        </p>
      )}
    </div>
  );
}
