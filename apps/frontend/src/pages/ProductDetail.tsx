import { useQuery } from '@apollo/client/react';
import { BadgeCheck, CreditCard, RotateCcw, ShoppingCart, Truck, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ProductArt } from '../components/ProductArt';
import {
  ClaimedBar,
  LiveStockCounter,
  ProductBadges,
  SoldOutOverlay,
} from '../components/product/live';
import { PriceBlock } from '../components/product/PriceBlock';
import { useAddToCart } from '../components/product/useAddToCart';
import { Button, EmptyState, ErrorState, Skeleton, cx } from '../components/ui';
import { PRODUCT, type ProductDetail } from '../graphql/operations';
import { categoryById } from '../lib/categories';
import { formatPaise } from '../lib/money';

function BuyButtons({ product, sticky = false }: { product: ProductDetail; sticky?: boolean }) {
  const { add, blocked, inCart } = useAddToCart(product);
  const navigate = useNavigate();
  return (
    <div className={cx('flex gap-2', sticky && 'w-full')}>
      <Button
        variant="secondary"
        className={cx('flex-1', sticky && 'px-2')}
        disabled={!!blocked}
        onClick={add}
      >
        {!sticky && <ShoppingCart aria-hidden className="size-4" />}
        {blocked ??
          (inCart
            ? sticky
              ? `Add more (${inCart})`
              : `Add another (${inCart} in cart)`
            : 'Add to cart')}
      </Button>
      <Button
        variant="amber"
        className={cx('flex-1', sticky && 'px-2')}
        disabled={!!blocked}
        onClick={() => {
          if (!inCart) add();
          navigate('/checkout');
        }}
      >
        {!sticky && <Zap aria-hidden className="size-4" />}Buy now
      </Button>
    </div>
  );
}

export default function ProductDetailPage() {
  const { id = '' } = useParams();
  const { data, loading, error, refetch } = useQuery(PRODUCT, {
    variables: { id },
    fetchPolicy: 'cache-and-network',
  });
  const [view, setView] = useState<0 | 1 | 2>(0);
  const p = data?.product;

  if (error && !data)
    return <ErrorState title="We could not load this product" onRetry={() => void refetch()} />;
  if (loading && !p)
    return (
      <div className="grid gap-6 md:grid-cols-2">
        <Skeleton className="aspect-[4/3] w-full" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  if (!p)
    return (
      <EmptyState
        title="Product not found"
        message="It may have been removed."
        action={
          <Link to="/" className="font-semibold text-orbit-600">
            Back to home
          </Link>
        }
      />
    );

  const cat = categoryById(p.category);
  const trust = [
    { icon: Truck, t: 'Free delivery' },
    { icon: RotateCcw, t: '10 day returns' },
    { icon: CreditCard, t: 'Secure payments' },
    { icon: BadgeCheck, t: 'Genuine product' },
  ];

  return (
    <div className="pb-24 md:pb-0">
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-ink-600">
        <Link to="/" className="hover:underline">
          Home
        </Link>{' '}
        /{' '}
        {cat && (
          <>
            <Link to={`/c/${cat.slug}`} className="hover:underline">
              {cat.label}
            </Link>{' '}
            /{' '}
          </>
        )}
        <span className="text-ink-900">{p.name}</span>
      </nav>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <div className="relative overflow-hidden rounded-xl bg-white shadow-card">
            <ProductArt
              imageKey={p.imageKey}
              alt={`${p.name}, view ${view + 1} of 3`}
              variant={view}
              className="aspect-[4/3] w-full"
            />
            {p.isSoldOut && <SoldOutOverlay />}
          </div>
          <ul className="mt-3 flex gap-2" aria-label="Product images">
            {([0, 1, 2] as const).map((v) => (
              <li key={v}>
                <button
                  type="button"
                  onClick={() => setView(v)}
                  aria-label={`Show image ${v + 1}`}
                  aria-pressed={view === v}
                  className={cx(
                    'w-20 overflow-hidden rounded-lg border-2',
                    view === v ? 'border-orbit-600' : 'border-transparent',
                  )}
                >
                  <ProductArt
                    imageKey={p.imageKey}
                    alt=""
                    variant={v}
                    className="aspect-[4/3] w-full"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <ProductBadges product={p} />
            <h1 className="text-2xl font-bold leading-tight">{p.name}</h1>
          </div>
          <PriceBlock product={p} size="lg" />
          <div className="space-y-2 rounded-lg bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <LiveStockCounter product={p} className="text-base" />
              <span className="text-xs text-ink-600">Max {p.maxPerCustomer} per customer</span>
            </div>
            <ClaimedBar product={p} />
          </div>
          <div className="hidden md:block">
            <BuyButtons product={p} />
          </div>
          <ul className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {trust.map(({ icon: Icon, t }) => (
              <li
                key={t}
                className="flex flex-col items-center gap-1 rounded-lg bg-white p-2 text-center shadow-card"
              >
                <Icon aria-hidden className="size-5 text-orbit-600" />
                {t}
              </li>
            ))}
          </ul>
          <section aria-labelledby="highlights">
            <h2 id="highlights" className="mb-2 text-lg font-semibold">
              Key highlights
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-ink-900">
              {p.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="about">
            <h2 id="about" className="mb-2 text-lg font-semibold">
              About this product
            </h2>
            <p className="text-sm leading-6 text-ink-600">{p.description}</p>
          </section>
        </div>
      </div>

      {/* Sticky buy bar for phones: always one tap away. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-300 bg-white p-3 shadow-[0_-4px_12px_rgb(0_0_0/0.08)] md:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <div className="shrink-0">
            <p className="text-lg font-bold tabular-nums leading-tight">
              {formatPaise(p.currentPrice)}
            </p>
            <LiveStockCounter product={p} className="text-xs" />
          </div>
          <BuyButtons product={p} sticky />
        </div>
      </div>
    </div>
  );
}
