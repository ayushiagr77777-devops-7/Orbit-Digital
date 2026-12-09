import { useQuery } from '@apollo/client/react';
import { SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ProductCard, ProductCardSkeleton } from '../components/product/ProductCard';
import { Button, EmptyState, ErrorState } from '../components/ui';
import { PRODUCTS, PRODUCTS_BY_CATEGORY, type Product } from '../graphql/operations';
import { categoryById, categoryBySlug } from '../lib/categories';
import { dealPercent } from '../lib/deals';

type Sort = 'discount' | 'priceAsc' | 'priceDesc' | 'fewest';
interface Filters {
  min: string;
  max: string;
  discount: number;
  inStock: boolean;
  doorbusters: boolean;
}
const NO_FILTERS: Filters = { min: '', max: '', discount: 0, inStock: false, doorbusters: false };

export function applyFilters(list: Product[], f: Filters, sort: Sort): Product[] {
  const min = f.min ? Number(f.min) * 100 : 0;
  const max = f.max ? Number(f.max) * 100 : Infinity;
  const out = list.filter(
    (p) =>
      p.currentPrice >= min &&
      p.currentPrice <= max &&
      dealPercent(p) >= f.discount &&
      (!f.inStock || !p.isSoldOut) &&
      (!f.doorbusters || p.isDoorbuster),
  );
  const by: Record<Sort, (a: Product, b: Product) => number> = {
    discount: (a, b) => dealPercent(b) - dealPercent(a),
    priceAsc: (a, b) => a.currentPrice - b.currentPrice,
    priceDesc: (a, b) => b.currentPrice - a.currentPrice,
    // Sold out items go last so "fewest left" shows what is genuinely about to run out.
    fewest: (a, b) => (a.isSoldOut ? 1 : 0) - (b.isSoldOut ? 1 : 0) || a.stock - b.stock,
  };
  return [...out].sort(by[sort]);
}

function FilterPanel({ f, set }: { f: Filters; set: (f: Filters) => void }) {
  return (
    <form className="space-y-5 text-sm" aria-label="Filters" onSubmit={(e) => e.preventDefault()}>
      <fieldset>
        <legend className="mb-2 font-semibold">Price (₹)</legend>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="min">
            Minimum price
          </label>
          <input
            id="min"
            inputMode="numeric"
            placeholder="Min"
            value={f.min}
            onChange={(e) => set({ ...f, min: e.target.value.replace(/\D/g, '') })}
            className="min-h-11 w-full rounded-lg border border-ink-300 px-3"
          />
          <span aria-hidden>to</span>
          <label className="sr-only" htmlFor="max">
            Maximum price
          </label>
          <input
            id="max"
            inputMode="numeric"
            placeholder="Max"
            value={f.max}
            onChange={(e) => set({ ...f, max: e.target.value.replace(/\D/g, '') })}
            className="min-h-11 w-full rounded-lg border border-ink-300 px-3"
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Discount</legend>
        {[0, 20, 30, 40, 50].map((d) => (
          <label key={d} className="flex min-h-9 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="discount"
              checked={f.discount === d}
              onChange={() => set({ ...f, discount: d })}
              className="size-4 accent-orbit-600"
            />
            {d === 0 ? 'Any discount' : `${d}% off or more`}
          </label>
        ))}
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="mb-2 font-semibold">Availability</legend>
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={f.inStock}
            onChange={(e) => set({ ...f, inStock: e.target.checked })}
            className="size-4 accent-orbit-600"
          />
          In stock only
        </label>
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={f.doorbusters}
            onChange={(e) => set({ ...f, doorbusters: e.target.checked })}
            className="size-4 accent-orbit-600"
          />
          Doorbusters only
        </label>
      </fieldset>
      <Button
        variant="ghost"
        className="w-full border border-ink-300"
        onClick={() => set(NO_FILTERS)}
      >
        Clear filters
      </Button>
    </form>
  );
}

/** Category page and search results share one component. All filtering and sorting is client-side. */
export default function Listing() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const category = categoryBySlug(slug);
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>('discount');
  const [showFilters, setShowFilters] = useState(false);

  const byCategory = useQuery(PRODUCTS_BY_CATEGORY, {
    variables: { category: category?.id ?? 'SMARTPHONES' },
    skip: !category,
    fetchPolicy: 'cache-and-network',
  });
  const all = useQuery(PRODUCTS, { skip: !!category, fetchPolicy: 'cache-and-network' });
  const active = category ? byCategory : all;
  const base = active.data?.products;

  const shown = useMemo(() => {
    let list = base ?? [];
    if (q)
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (categoryById(p.category)?.label ?? '').toLowerCase().includes(q),
      );
    return applyFilters(list, filters, sort);
  }, [base, q, filters, sort]);

  if (slug && !category)
    return (
      <EmptyState
        title="We do not have that category"
        action={
          <Link to="/" className="font-semibold text-orbit-600">
            Back to home
          </Link>
        }
      />
    );
  const title = category
    ? category.label
    : q
      ? `Search results for "${params.get('q')}"`
      : 'All products';

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p aria-live="polite" className="text-sm text-ink-600">
            {base ? `${shown.length} ${shown.length === 1 ? 'product' : 'products'}` : 'Loading...'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="lg:hidden"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((s) => !s)}
          >
            <SlidersHorizontal aria-hidden className="size-4" />
            Filters
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium">Sort by</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="min-h-11 rounded-lg border border-ink-300 bg-white px-3"
            >
              <option value="discount">Biggest discount</option>
              <option value="priceAsc">Price: low to high</option>
              <option value="priceDesc">Price: high to low</option>
              <option value="fewest">Fewest left</option>
            </select>
          </label>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <aside
          className={`${showFilters ? 'block' : 'hidden'} h-fit rounded-xl bg-white p-4 shadow-card lg:sticky lg:top-36 lg:block`}
        >
          <FilterPanel f={filters} set={setFilters} />
        </aside>
        <div>
          {active.error && !base ? (
            <ErrorState
              title="We could not load products"
              message="Check your connection and try again."
              onRetry={() => void active.refetch()}
            />
          ) : !base ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <EmptyState
              title="No products match"
              message="Try removing a filter or searching for something else."
              action={<Button onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {shown.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
