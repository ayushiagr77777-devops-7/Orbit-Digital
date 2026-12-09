import { useMutation } from '@apollo/client/react';
import { CircleAlert } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ProductArt } from '../components/ProductArt';
import { Button, ErrorState } from '../components/ui';
import { CHECKOUT, type FailedLine } from '../graphql/operations';
import { useSale } from '../hooks/sale';
import { reasonMessage } from '../lib/reasons';
import { formatPaise } from '../lib/money';
import { PriceSummary, useCartLines } from './Cart';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const orderStorageKey = (id: string) => `orbit.order.${id}`;

export default function CheckoutPage() {
  const { cart, lines, query } = useCartLines();
  const { status } = useSale();
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => sessionStorage.getItem('orbit.email') ?? '');
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState<FailedLine[] | null>(null);
  const [networkError, setNetworkError] = useState(false);
  const [run, { loading }] = useMutation(CHECKOUT);

  // One idempotency key per attempt (feature #25). It is kept if the network fails, so a
  // retry can never create a second order. It is discarded after any real answer.
  const attemptKey = useRef<string | null>(null);
  // Set just before the cart is cleared, so the empty-cart redirect below does not
  // override the move to the confirmation page.
  const justPlaced = useRef(false);

  if (cart.items.length === 0 && !justPlaced.current) return <Navigate to="/cart" replace />;
  if (query.error && !query.data)
    return <ErrorState title="We could not load your order" onRetry={() => void query.refetch()} />;
  if (!query.data)
    return (
      <p className="p-6 text-center text-ink-600" role="status">
        Loading your order...
      </p>
    );

  const emailValid = EMAIL.test(email.trim());
  const nameOf = (id: string) => lines.find((l) => l.product.id === id)?.product;

  const place = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!emailValid || loading) return;
    setFailed(null);
    setNetworkError(false);
    attemptKey.current ??= `ck-${crypto.randomUUID()}`;
    try {
      const { data } = await run({
        variables: {
          input: {
            email: email.trim(),
            idempotencyKey: attemptKey.current,
            lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
          },
        },
      });
      attemptKey.current = null; // a real answer arrived: the next click is a new attempt
      const result = data?.checkout;
      if (result?.status === 'CONFIRMED' && result.order) {
        sessionStorage.setItem('orbit.email', email.trim());
        sessionStorage.setItem(orderStorageKey(result.order.id), JSON.stringify(result.order));
        justPlaced.current = true;
        navigate(`/order/${result.order.id}`, { replace: true });
        cart.clear();
      } else {
        setFailed(result?.failedLines ?? []);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      setNetworkError(true); // key kept on purpose
    }
  };

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Checkout</h1>

      {failed && (
        <div role="alert" className="mb-4 rounded-xl border border-danger-600 bg-danger-50 p-4">
          <h2 className="flex items-center gap-2 font-semibold text-danger-700">
            <CircleAlert aria-hidden className="size-5" />
            We could not place your order
          </h2>
          <p className="mt-1 text-sm text-ink-900">
            Nothing was charged and your stock was not touched. Please fix the items below.
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {failed.map((f) => {
              const p = nameOf(f.productId);
              return (
                <li key={f.productId}>
                  <span className="font-semibold">{p?.name ?? 'An item'}:</span>{' '}
                  {reasonMessage(f.reason, {
                    available: f.available,
                    maxPerCustomer: p?.maxPerCustomer,
                  })}
                </li>
              );
            })}
          </ul>
          <div className="mt-3">
            <Link to="/cart" className="font-semibold text-orbit-600 hover:underline">
              Back to cart
            </Link>
          </div>
        </div>
      )}
      {networkError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-amber-500 bg-amber-100 p-4 text-sm font-medium"
        >
          We could not reach the server. Your order was not duplicated, so it is safe to press Place
          order again.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <form onSubmit={place} noValidate className="space-y-5">
          <section className="rounded-xl bg-white p-4 shadow-card">
            <h2 className="mb-3 text-lg font-semibold">Contact</h2>
            <label htmlFor="email" className="mb-1 block text-sm font-medium">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={touched && !emailValid}
              aria-describedby="email-help"
              className="min-h-11 w-full rounded-lg border border-ink-300 px-3 aria-[invalid=true]:border-danger-600"
              placeholder="you@example.com"
            />
            <p
              id="email-help"
              className={`mt-1 text-xs ${touched && !emailValid ? 'font-medium text-danger-600' : 'text-ink-600'}`}
            >
              {touched && !emailValid
                ? 'Enter a valid email address.'
                : 'We use your email to apply the per-customer purchase limit. No account needed.'}
            </p>
          </section>

          <section className="rounded-xl bg-white p-4 shadow-card" aria-labelledby="review">
            <h2 id="review" className="mb-3 text-lg font-semibold">
              Review items
            </h2>
            <ul className="divide-y divide-ink-300/60">
              {lines.map((l) => (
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
                    <p className="text-xs text-ink-600">
                      Qty {l.quantity} × {formatPaise(l.product.currentPrice)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatPaise(l.product.currentPrice * l.quantity)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl bg-white p-4 text-sm shadow-card">
            <h2 className="mb-1 text-lg font-semibold">Payment</h2>
            <p className="text-ink-600">
              This is a demo. Payment is simulated and marked as authorized. A real payment provider
              would plug in here.
            </p>
          </section>

          <Button
            type="submit"
            variant="amber"
            className="w-full"
            loading={loading}
            disabled={status !== 'LIVE'}
          >
            {loading
              ? 'Placing your order...'
              : status === 'LIVE'
                ? 'Place order'
                : 'Sale is not live'}
          </Button>
        </form>
        <div className="lg:sticky lg:top-36 lg:h-fit">
          <PriceSummary lines={lines} />
        </div>
      </div>
    </div>
  );
}
