import { CircleCheck } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { ProductArt } from '../components/ProductArt';
import type { OrderResult } from '../graphql/operations';
import { formatPaise } from '../lib/money';
import { orderStorageKey } from './Checkout';

const COLORS = ['#3D5AFE', '#FFB020', '#0A7A42', '#D92D20', '#9FB3FF'];

/** A short celebration. Skipped entirely for people who prefer reduced motion. */
function Confetti() {
  const reduce =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bits = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        left: (i * 37) % 100,
        delay: (i % 7) * 0.12,
        color: COLORS[i % COLORS.length]!,
      })),
    [],
  );
  if (reduce) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 overflow-hidden">
      {bits.map((b, i) => (
        <span
          key={i}
          className="confetti absolute top-0 h-3 w-2 rounded-sm"
          style={{ left: `${b.left}%`, backgroundColor: b.color, animationDelay: `${b.delay}s` }}
        />
      ))}
    </div>
  );
}

export default function OrderSuccess() {
  const { id = '' } = useParams();
  const order = useMemo<OrderResult | null>(() => {
    try {
      return JSON.parse(
        sessionStorage.getItem(orderStorageKey(id)) ?? 'null',
      ) as OrderResult | null;
    } catch {
      return null;
    }
  }, [id]);

  return (
    <div className="relative mx-auto max-w-2xl">
      <Confetti />
      <div className="relative rounded-2xl bg-white p-6 text-center shadow-card sm:p-10">
        <CircleCheck aria-hidden className="mx-auto size-16 text-success-700" />
        <h1 className="mt-3 text-2xl font-extrabold">Order confirmed</h1>
        <p className="mt-1 text-sm text-ink-600">
          Order number{' '}
          <span className="font-mono font-semibold text-ink-900">
            {id.slice(0, 8).toUpperCase()}
          </span>
        </p>
        {order ? (
          <>
            <p className="mt-1 text-sm text-ink-600">
              A confirmation would be sent to {order.email}. (Emails are out of scope for this
              demo.)
            </p>
            <ul className="mt-6 divide-y divide-ink-300/60 text-left">
              {order.lines.map((l) => (
                <li key={l.product.id} className="flex items-center gap-3 py-3">
                  <div className="w-16 shrink-0 overflow-hidden rounded-md">
                    <ProductArt
                      imageKey={l.product.imageKey}
                      alt={l.product.name}
                      className="aspect-[4/3] w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{l.product.name}</p>
                    <p className="text-xs text-ink-600">Qty {l.quantity}</p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatPaise(l.unitPrice * l.quantity)}
                  </p>
                </li>
              ))}
            </ul>
            <dl className="mt-2 space-y-1 border-t border-ink-300 pt-3 text-left text-sm">
              <div className="flex justify-between text-base font-bold">
                <dt>Total paid</dt>
                <dd className="tabular-nums">{formatPaise(order.total)}</dd>
              </div>
              <div className="flex justify-between font-semibold text-success-700">
                <dt>You saved</dt>
                <dd className="tabular-nums">{formatPaise(order.totalSavings)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="mt-3 text-sm text-ink-600">
            Your order is confirmed. The item details are only kept on the device that placed the
            order.
          </p>
        )}
        <Link
          to="/"
          className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-orbit-600 px-5 text-sm font-semibold text-white hover:bg-orbit-700"
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
