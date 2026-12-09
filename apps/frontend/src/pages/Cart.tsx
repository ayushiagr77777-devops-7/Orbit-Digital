import { useQuery } from '@apollo/client/react';
import { CircleAlert, Trash2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ProductArt } from '../components/ProductArt';
import { PriceBlock } from '../components/product/PriceBlock';
import { Button, EmptyState, ErrorState, Skeleton, Stepper } from '../components/ui';
import { PRODUCTS, type Product } from '../graphql/operations';
import { MAX_CART_LINES, useCart } from '../hooks/cart';
import { useSale } from '../hooks/sale';
import { useToast } from '../hooks/toast';
import { formatPaise } from '../lib/money';

export interface CartLine {
  product: Product;
  quantity: number;
  cap: number;
}

/** Price breakdown shown in the cart and at checkout. */
export function summarise(lines: { product: Product; quantity: number }[]) {
  const totalMrp = lines.reduce((s, l) => s + l.product.mrp * l.quantity, 0);
  const payable = lines.reduce((s, l) => s + l.product.currentPrice * l.quantity, 0);
  return { totalMrp, discount: totalMrp - payable, payable };
}

export function useCartLines() {
  const cart = useCart();
  const query = useQuery(PRODUCTS, { fetchPolicy: 'cache-and-network' });
  const byId = useMemo(
    () => new Map((query.data?.products ?? []).map((p) => [p.id, p])),
    [query.data],
  );
  const lines: CartLine[] = cart.items.flatMap((i) => {
    const product = byId.get(i.productId);
    return product
      ? [{ product, quantity: i.quantity, cap: Math.min(product.maxPerCustomer, product.stock) }]
      : [];
  });
  return { cart, lines, query, missing: cart.items.length - lines.length };
}

export function PriceSummary({ lines }: { lines: { product: Product; quantity: number }[] }) {
  const { totalMrp, discount, payable } = summarise(lines);
  return (
    <section aria-labelledby="summary" className="rounded-xl bg-white p-4 shadow-card">
      <h2 id="summary" className="mb-3 text-lg font-semibold">
        Price details
      </h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt>Total MRP</dt>
          <dd className="tabular-nums">{formatPaise(totalMrp)}</dd>
        </div>
        <div className="flex justify-between text-success-700">
          <dt>Black Friday discount</dt>
          <dd className="tabular-nums">- {formatPaise(discount)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Delivery</dt>
          <dd className="font-medium text-success-700">Free</dd>
        </div>
        <div className="flex justify-between border-t border-ink-300 pt-3 text-base font-bold">
          <dt>Total payable</dt>
          <dd className="tabular-nums">{formatPaise(payable)}</dd>
        </div>
      </dl>
      {discount > 0 && (
        <p className="mt-3 rounded-lg bg-success-50 p-2 text-center text-sm font-semibold text-success-700">
          You save {formatPaise(discount)} on this order
        </p>
      )}
      <p className="mt-2 text-xs text-ink-600">Inclusive of all taxes</p>
    </section>
  );
}

export default function CartPage() {
  const { cart, lines, query, missing } = useCartLines();
  const { status } = useSale();
  const toast = useToast();
  const navigate = useNavigate();

  // Keep quantities valid as stock moves under the shopper's feet.
  useEffect(() => {
    for (const l of lines) {
      if (l.cap >= 1 && l.quantity > l.cap) {
        cart.setQuantity(l.product.id, l.cap, l.cap);
        toast.push({
          tone: 'warning',
          title: `Quantity reduced to ${l.cap}`,
          body: `${l.product.name}: stock or limit changed`,
        });
      }
    }
  }, [lines.map((l) => `${l.product.id}:${l.quantity}:${l.cap}`).join('|')]);

  if (cart.items.length === 0)
    return (
      <EmptyState
        title="Your cart is empty"
        message="Add something from the Black Friday deals."
        action={
          <Link to="/" className="font-semibold text-orbit-600">
            Browse deals
          </Link>
        }
      />
    );
  if (query.error && !query.data)
    return <ErrorState title="We could not load your cart" onRetry={() => void query.refetch()} />;
  if (!query.data)
    return (
      <div className="space-y-3">
        {cart.items.map((i) => (
          <Skeleton key={i.productId} className="h-32 w-full" />
        ))}
      </div>
    );

  const soldOut = lines.filter((l) => l.product.isSoldOut);
  const blocked = soldOut.length > 0 || missing > 0 || status !== 'LIVE';

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold">Your cart</h1>
      <p className="mb-4 text-sm text-ink-600">
        {cart.items.length} of {MAX_CART_LINES} products. You can buy up to {MAX_CART_LINES}{' '}
        different products at once.
      </p>

      {status !== 'LIVE' && (
        <p
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-lg bg-amber-100 p-3 text-sm font-medium"
        >
          <CircleAlert aria-hidden className="size-4" />
          {status === 'UPCOMING'
            ? 'The sale has not started yet. You can check out when it goes live.'
            : 'The sale has ended, so checkout is closed.'}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <ul className="space-y-3">
          {lines.map(({ product: p, quantity, cap }) => (
            <li key={p.id} className="rounded-xl bg-white p-3 shadow-card">
              <div className="flex gap-3">
                <Link
                  to={`/p/${p.id}`}
                  className="w-24 shrink-0 overflow-hidden rounded-lg sm:w-32"
                >
                  <ProductArt imageKey={p.imageKey} alt={p.name} className="aspect-[4/3] w-full" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/p/${p.id}`}
                    className="line-clamp-2 text-sm font-semibold hover:underline"
                  >
                    {p.name}
                  </Link>
                  <div className="mt-1">
                    <PriceBlock product={p} showEmi={false} />
                  </div>
                  {p.isSoldOut && (
                    <p
                      role="alert"
                      className="mt-2 flex items-center gap-1 text-sm font-semibold text-danger-600"
                    >
                      <CircleAlert aria-hidden className="size-4" />
                      Just sold out. Remove it to continue.
                    </p>
                  )}
                  {!p.isSoldOut && p.isLowStock && (
                    <p
                      aria-live="polite"
                      className="pulse-soft mt-2 text-sm font-semibold text-danger-600"
                    >
                      Hurry, only {p.stock} left
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                {p.isSoldOut ? (
                  <span />
                ) : (
                  <div className="flex items-center gap-2">
                    <Stepper
                      value={quantity}
                      max={cap}
                      label={p.name}
                      onChange={(n) => cart.setQuantity(p.id, n, cap)}
                    />
                    {quantity >= cap && <span className="text-xs text-ink-600">Max {cap}</span>}
                  </div>
                )}
                <Button
                  variant="ghost"
                  aria-label={`Remove ${p.name} from cart`}
                  onClick={() => cart.remove(p.id)}
                >
                  <Trash2 aria-hidden className="size-4" />
                  Remove
                </Button>
              </div>
            </li>
          ))}
          {missing > 0 && (
            <li className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">
              Some items in your cart are no longer available. Please remove them.
              <Button
                variant="ghost"
                className="ml-2"
                onClick={() => {
                  cart.items
                    .filter((i) => !lines.some((l) => l.product.id === i.productId))
                    .forEach((i) => cart.remove(i.productId));
                }}
              >
                Remove them
              </Button>
            </li>
          )}
        </ul>
        <div className="space-y-3 lg:sticky lg:top-36 lg:h-fit">
          <PriceSummary lines={lines} />
          <Button
            variant="amber"
            className="w-full"
            disabled={blocked}
            onClick={() => navigate('/checkout')}
          >
            Proceed to checkout
          </Button>
          {soldOut.length > 0 && (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => soldOut.forEach((l) => cart.remove(l.product.id))}
            >
              Remove sold out items
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
