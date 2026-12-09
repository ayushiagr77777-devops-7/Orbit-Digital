import { useMutation, useQuery, useSubscription } from '@apollo/client/react';
import { PackagePlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../components/ui';
import { PRODUCTS, RECENT_STOCK_EVENTS, RESTOCK, STOCK_UPDATED } from '../graphql/operations';
import { useToast } from '../hooks/toast';
import { Card, darkInput, timeOf } from './ui';

const chip = {
  SALE: 'bg-orbit-600/30 text-orbit-100',
  RESTOCK: 'bg-emerald-500/20 text-emerald-300',
  ADJUSTMENT: 'bg-amber-500/20 text-amber-300',
} as const;

export default function Warehouse() {
  const toast = useToast();
  const products = useQuery(PRODUCTS, { fetchPolicy: 'cache-and-network' });
  const events = useQuery(RECENT_STOCK_EVENTS, {
    variables: { limit: 50 },
    pollInterval: 5000,
    fetchPolicy: 'cache-and-network',
  });
  const [restock, { loading }] = useMutation(RESTOCK);
  useSubscription(STOCK_UPDATED); // keeps the stock number next to the form live

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [qty, setQty] = useState('10');

  const list = products.data?.products ?? [];
  const matches = useMemo(
    () =>
      list
        .filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(search.trim().toLowerCase()))
        .slice(0, 8),
    [list, search],
  );
  const selected = list.find((p) => p.id === selectedId);
  const quantity = Number(qty);
  const qtyValid = Number.isInteger(quantity) && quantity >= 1 && quantity <= 100000;

  const submit = async () => {
    if (!selected || !qtyValid) return;
    try {
      const { data } = await restock({ variables: { productId: selected.id, quantity } });
      toast.push({
        tone: 'success',
        title: `Restocked ${selected.name}`,
        body: `Now ${data?.restockProduct.stock} in stock. Every screen updated.`,
      });
      void events.refetch();
    } catch (e) {
      toast.push({
        tone: 'danger',
        title: 'Restock failed',
        body: e instanceof Error ? e.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Warehouse</h1>
      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Card
          title="Restock"
          action={<PackagePlus aria-hidden className="size-4 text-emerald-400" />}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div>
              <label htmlFor="product-search" className="mb-1 block text-xs text-white/60">
                Find a product
              </label>
              <input
                id="product-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or SKU"
                className={darkInput}
              />
              <ul
                className="mt-2 max-h-52 space-y-1 overflow-y-auto"
                aria-label="Matching products"
              >
                {matches.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={p.id === selectedId}
                      onClick={() => setSelectedId(p.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${p.id === selectedId ? 'bg-orbit-600 text-white' : 'bg-navy-900 hover:bg-navy-700'}`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span
                        className={`shrink-0 text-xs tabular-nums ${p.isSoldOut ? 'font-bold text-red-300' : 'text-white/60'}`}
                      >
                        {p.isSoldOut ? 'SOLD OUT' : `${p.stock} left`}
                      </span>
                    </button>
                  </li>
                ))}
                {matches.length === 0 && (
                  <li className="px-1 text-sm text-white/50">No product matches.</li>
                )}
              </ul>
            </div>
            <div>
              <label htmlFor="qty" className="mb-1 block text-xs text-white/60">
                Units to add
              </label>
              <input
                id="qty"
                inputMode="numeric"
                value={qty}
                onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
                aria-invalid={!qtyValid}
                className={darkInput}
              />
              {!qtyValid && (
                <p className="mt-1 text-xs text-red-300">Enter a whole number from 1 to 100000.</p>
              )}
            </div>
            {selected && (
              <p className="rounded-lg bg-navy-900 p-2 text-sm" aria-live="polite">
                {selected.name}: <b className="tabular-nums">{selected.stock}</b> now,{' '}
                <b className="tabular-nums text-emerald-400">
                  {selected.stock + (qtyValid ? quantity : 0)}
                </b>{' '}
                after restock.
              </p>
            )}
            <Button
              type="submit"
              variant="amber"
              className="w-full"
              loading={loading}
              disabled={!selected || !qtyValid}
            >
              Restock
            </Button>
          </form>
        </Card>

        <Card title="Stock history">
          {events.error && !events.data ? (
            <p role="alert" className="text-red-300">
              Could not load history.{' '}
              <button className="underline" onClick={() => void events.refetch()}>
                Retry
              </button>
            </p>
          ) : (
            <div className="max-h-[32rem] overflow-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Most recent stock changes</caption>
                <thead className="sticky top-0 bg-navy-800">
                  <tr className="text-left text-xs uppercase text-white/50">
                    <th scope="col" className="pb-2">
                      Time
                    </th>
                    <th scope="col" className="pb-2">
                      Product
                    </th>
                    <th scope="col" className="pb-2">
                      Type
                    </th>
                    <th scope="col" className="pb-2 text-right">
                      Change
                    </th>
                    <th scope="col" className="pb-2 text-right">
                      Stock after
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700">
                  {(events.data?.recentStockEvents ?? []).map((e) => (
                    <tr key={e.id}>
                      <td className="py-1.5 pr-3 whitespace-nowrap text-white/60">
                        {timeOf(e.createdAt)}
                      </td>
                      <td className="py-1.5 pr-3">{e.product.name}</td>
                      <td className="py-1.5 pr-3">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${chip[e.type]}`}
                        >
                          {e.type}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 pr-3 text-right font-semibold tabular-nums ${e.change > 0 ? 'text-emerald-400' : 'text-red-300'}`}
                      >
                        {e.change > 0 ? '+' : ''}
                        {e.change}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{e.stockAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {events.data?.recentStockEvents.length === 0 && (
                <p className="py-6 text-center text-sm text-white/50">No stock changes yet.</p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
