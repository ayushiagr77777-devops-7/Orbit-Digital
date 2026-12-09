import { useQuery } from '@apollo/client/react';
import { Flame, Percent, Truck, WalletCards } from 'lucide-react';
import { Link } from 'react-router';
import { CountdownTimer } from '../components/CountdownTimer';
import { ProductCard, ProductCardSkeleton } from '../components/product/ProductCard';
import { ProductRail, RailItem } from '../components/product/ProductRail';
import { Button, ErrorState } from '../components/ui';
import { PRODUCTS } from '../graphql/operations';
import { useSale } from '../hooks/sale';
import { CATEGORIES } from '../lib/categories';
import { dealPercent } from '../lib/deals';

function Hero() {
  const sale = useSale();
  return (
    <section
      aria-label="Black Friday sale"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-800 to-orbit-700 p-6 text-white sm:p-10"
    >
      <div
        aria-hidden
        className="absolute -right-16 -top-16 size-64 rounded-full border-[18px] border-amber-500/30"
      />
      <div
        aria-hidden
        className="absolute -bottom-24 right-24 size-72 rounded-full border-[10px] border-white/10"
      />
      <div className="relative max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-widest text-amber-500">
          {sale.name}
        </p>
        {sale.status === 'LIVE' && (
          <>
            <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-danger-600 px-3 py-1 text-xs font-bold tracking-wider">
              <span aria-hidden className="size-2 animate-pulse rounded-full bg-white" />
              LIVE NOW
            </span>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
              Up to 70% off. Limited stock.
            </h1>
            <p className="mt-2 text-white/80">
              Doorbusters go fast. Watch the stock drop in real time.
            </p>
            <p className="mt-5 text-sm text-white/70">Sale ends in</p>
            <CountdownTimer
              target={sale.endsAt}
              label="Sale ends in"
              className="block text-4xl font-extrabold text-amber-500 sm:text-6xl"
            />
          </>
        )}
        {sale.status === 'UPCOMING' && (
          <>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
              The biggest electronics sale is almost here.
            </h1>
            <p className="mt-5 text-sm text-white/70">Sale starts in</p>
            <CountdownTimer
              target={sale.startsAt}
              label="Sale starts in"
              className="block text-4xl font-extrabold text-amber-500 sm:text-6xl"
            />
          </>
        )}
        {sale.status === 'ENDED' && (
          <>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
              Sale ended. Thank you for shopping.
            </h1>
            <p className="mt-2 text-white/80">
              Everything is back to regular prices. Browse the full range below.
            </p>
          </>
        )}
        {sale.status === null && !sale.loading && (
          <h1 className="mt-3 text-3xl font-extrabold sm:text-5xl">
            Electronics that move at your speed.
          </h1>
        )}
        {sale.status === null && sale.loading && (
          <div className="skeleton mt-4 h-24 w-full rounded-lg opacity-30" />
        )}
        <Button
          variant="amber"
          className="mt-6"
          onClick={() =>
            document.getElementById('doorbusters')?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          Shop doorbusters
        </Button>
      </div>
    </section>
  );
}

const OFFERS = [
  { icon: Percent, text: 'Extra 10% instant discount on select bank cards' },
  { icon: WalletCards, text: 'No cost EMI on orders above ₹10,000' },
  { icon: Truck, text: 'Free delivery on every order' },
];

export default function Home() {
  const { data, loading, error, refetch } = useQuery(PRODUCTS, {
    fetchPolicy: 'cache-and-network',
  });
  const products = data?.products ?? [];
  const doorbusters = products.filter((p) => p.isDoorbuster);

  return (
    <div className="space-y-10">
      <Hero />

      <ul
        className="grid gap-2 rounded-xl bg-amber-100 p-3 text-sm font-medium text-navy-900 md:grid-cols-3"
        aria-label="Current offers"
      >
        {OFFERS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2">
            <Icon aria-hidden className="size-4 shrink-0 text-amber-600" />
            {text}
          </li>
        ))}
      </ul>

      {error && !data ? (
        <ErrorState
          title="We could not load the deals"
          message="Check your connection and try again."
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <div id="doorbusters" className="scroll-mt-32">
            <ProductRail
              title="Doorbusters"
              subtitle="Steepest prices, smallest stock. When they are gone, they are gone."
              icon={<Flame aria-hidden className="size-6 text-danger-600" />}
            >
              {loading && !data
                ? Array.from({ length: 4 }, (_, i) => (
                    <RailItem key={i}>
                      <ProductCardSkeleton />
                    </RailItem>
                  ))
                : doorbusters.map((p) => (
                    <RailItem key={p.id}>
                      <ProductCard product={p} showClaimed className="h-full" />
                    </RailItem>
                  ))}
            </ProductRail>
          </div>

          <section aria-labelledby="shop-by-category">
            <h2 id="shop-by-category" className="mb-3 text-xl font-bold">
              Shop by category
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {CATEGORIES.map(({ slug, label, icon: Icon }) => (
                <li key={slug}>
                  <Link
                    to={`/c/${slug}`}
                    className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl bg-white p-4 text-center shadow-card transition hover:-translate-y-0.5 hover:shadow-lg"
                  >
                    <span className="grid size-12 place-items-center rounded-full bg-orbit-50 text-orbit-600">
                      <Icon aria-hidden className="size-6" />
                    </span>
                    <span className="text-sm font-semibold">{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {CATEGORIES.map((c) => {
            const top = products
              .filter((p) => p.category === c.id)
              .sort((a, b) => dealPercent(b) - dealPercent(a))
              .slice(0, 8);
            if (top.length === 0) return null;
            return (
              <ProductRail key={c.id} title={`Top deals in ${c.label}`} to={`/c/${c.slug}`}>
                {top.map((p) => (
                  <RailItem key={p.id}>
                    <ProductCard product={p} className="h-full" />
                  </RailItem>
                ))}
              </ProductRail>
            );
          })}
        </>
      )}
    </div>
  );
}
