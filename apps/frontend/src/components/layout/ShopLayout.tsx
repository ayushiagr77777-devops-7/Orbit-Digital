import { BadgeCheck, CreditCard, MapPin, RotateCcw, ShoppingCart, Truck, Zap } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { Logo } from '../../brand/Logo';
import { useCart } from '../../hooks/cart';
import { useConnection } from '../../hooks/live';
import { useSale } from '../../hooks/sale';
import { CATEGORIES } from '../../lib/categories';
import { CountdownTimer } from '../CountdownTimer';
import { cx } from '../ui';
import { SearchBox } from './SearchBox';

function UtilityBar() {
  const sale = useSale();
  return (
    <div className="bg-navy-800 text-xs text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5">
        <p className="flex min-w-0 items-center gap-2 truncate">
          <Zap aria-hidden className="size-3.5 shrink-0 text-amber-500" />
          {sale.status === 'LIVE' && (
            <>
              <span className="font-semibold text-amber-500">Black Friday Sale is LIVE</span>
              <span className="hidden sm:inline text-white/70">Ends in</span>
              <CountdownTimer target={sale.endsAt} label="Sale ends in" className="font-semibold" />
            </>
          )}
          {sale.status === 'UPCOMING' && (
            <>
              <span className="font-semibold text-amber-500">Black Friday starts in</span>
              <CountdownTimer
                target={sale.startsAt}
                label="Sale starts in"
                className="font-semibold"
              />
            </>
          )}
          {sale.status === 'ENDED' && (
            <span className="font-semibold">The Black Friday sale has ended</span>
          )}
          {sale.status === null && <span className="text-white/70">Orbit Digital</span>}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 sm:flex">
            <MapPin aria-hidden className="size-3" />
            Deliver to 452001
          </span>
          <a href="#help" className="hover:underline">
            Help
          </a>
        </div>
      </div>
    </div>
  );
}

function ConnectionDot() {
  const state = useConnection();
  const live = state === 'connected';
  return (
    <span
      role="status"
      className="flex items-center gap-1.5 whitespace-nowrap text-xs text-white/80"
      title={live ? 'Live updates are on' : 'Trying to reconnect'}
    >
      <span
        aria-hidden
        className={cx('size-2 rounded-full', live ? 'bg-emerald-400' : 'bg-ink-300')}
      />
      {live ? 'Live' : 'Reconnecting...'}
    </span>
  );
}

function Header() {
  const { count } = useCart();
  return (
    <header className="sticky top-0 z-30 bg-navy-900 text-white shadow-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <Link to="/" aria-label="Orbit Digital home" className="shrink-0">
          <Logo className="h-9 w-auto sm:h-10" />
        </Link>
        <SearchBox className="order-last w-full md:order-none md:w-auto md:flex-1 md:max-w-2xl" />
        <div className="ml-auto flex items-center gap-4">
          <ConnectionDot />
          <Link
            to="/cart"
            aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}
            className="relative grid size-11 place-items-center rounded-lg hover:bg-white/10"
          >
            <ShoppingCart aria-hidden className="size-6" />
            {count > 0 && (
              <span className="absolute right-0.5 top-0.5 grid min-w-5 place-items-center rounded-full bg-amber-500 px-1 text-xs font-bold text-navy-900">
                {count}
              </span>
            )}
          </Link>
        </div>
      </div>
      <nav aria-label="Categories" className="border-t border-white/10 bg-navy-800">
        <ul className="hide-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2">
          {CATEGORIES.map(({ slug, label, icon: Icon }) => (
            <li key={slug}>
              <NavLink
                to={`/c/${slug}`}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium hover:bg-white/10',
                    isActive && 'bg-white/15 text-amber-500',
                  )
                }
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

function Footer() {
  const trust = [
    { icon: Truck, title: 'Free delivery', body: 'On every order, no minimum' },
    { icon: RotateCcw, title: 'Easy returns', body: '10 day replacement promise' },
    { icon: CreditCard, title: 'Secure payments', body: 'Your details stay private' },
    { icon: BadgeCheck, title: 'Genuine products', body: '100% authentic, warranty included' },
  ];
  return (
    <footer className="mt-12 bg-navy-900 text-white">
      <div className="border-b border-white/10">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-6 md:grid-cols-4">
          {trust.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex items-start gap-3">
              <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-white/70">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <Logo className="h-10 w-auto" />
          <p className="mt-3 text-sm text-white/70">Electronics that move at your speed.</p>
          <p className="mt-4 text-xs text-white/60">
            Orbit Digital Retail Pvt. Ltd. (a fictional company for a technical demo)
            <br />
            12 Orbit Lane, Indore 452001, India
            <br />
            CIN: U00000XX0000PTC000000 (not real)
          </p>
        </div>
        <nav aria-label="Shop" className="text-sm">
          <h2 className="mb-2 font-semibold">Shop</h2>
          <ul className="space-y-1.5 text-white/70">
            {CATEGORIES.slice(0, 5).map((c) => (
              <li key={c.slug}>
                <Link className="hover:text-white" to={`/c/${c.slug}`}>
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div id="help" className="text-sm">
          <h2 className="mb-2 font-semibold">Help</h2>
          <ul className="space-y-1.5 text-white/70">
            <li>Orders and delivery</li>
            <li>Returns and refunds</li>
            <li>Warranty and support</li>
            <li>support@orbit-digital.example (fictional)</li>
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-white/50">
        Demo project. No real products are sold and no payments are taken. All brands are invented.
      </p>
    </footer>
  );
}

export function ShopLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3"
      >
        Skip to main content
      </a>
      <UtilityBar />
      <Header />
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
