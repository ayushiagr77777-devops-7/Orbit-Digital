import { useQuery } from '@apollo/client/react';
import { CircleAlert, ShieldCheck } from 'lucide-react';
import { Suspense, lazy } from 'react';
import { HOURLY_SALES, PRODUCT_REPORTS, SALE_SUMMARY } from '../graphql/operations';
import { formatPaise } from '../lib/money';
import { Bar, Card, KpiTile, formatMinutes } from './ui';

const HourlyChart = lazy(() => import('./HourlyChart'));

/** The proof of correctness (feature #21). Green and calm at 0, loud red if it ever isn't. */
export function OversoldBadge({ units }: { units: number }) {
  const ok = units === 0;
  return (
    <div
      role="status"
      data-testid="oversold"
      className={`flex items-center gap-4 rounded-xl border-2 p-5 ${ok ? 'border-emerald-500 bg-emerald-950/50' : 'border-red-500 bg-red-950'}`}
    >
      {ok ? (
        <ShieldCheck aria-hidden className="size-12 shrink-0 text-emerald-400" />
      ) : (
        <CircleAlert aria-hidden className="size-12 shrink-0 text-red-400" />
      )}
      <div>
        <p
          className={`text-4xl font-extrabold tabular-nums ${ok ? 'text-emerald-400' : 'text-red-300'}`}
        >
          {units} oversold
        </p>
        <p className="text-sm text-white/70">
          {ok
            ? 'Every unit sold was in stock. The guarantee holds.'
            : 'Units were sold that were not in stock. Investigate now.'}
        </p>
      </div>
    </div>
  );
}

export default function Reports() {
  const summary = useQuery(SALE_SUMMARY, { pollInterval: 15000, fetchPolicy: 'cache-and-network' });
  const reports = useQuery(PRODUCT_REPORTS, {
    pollInterval: 15000,
    fetchPolicy: 'cache-and-network',
  });
  const hourly = useQuery(HOURLY_SALES, { pollInterval: 15000, fetchPolicy: 'cache-and-network' });
  const s = summary.data?.saleSummary;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Reports</h1>
      {summary.error && !s ? (
        <p role="alert" className="rounded-lg bg-red-950 p-3 text-red-200">
          Reports are unavailable right now.{' '}
          <button className="underline" onClick={() => void summary.refetch()}>
            Retry
          </button>
        </p>
      ) : (
        <>
          <OversoldBadge units={s?.oversoldUnits ?? 0} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiTile label="Orders" value={s?.totalOrders ?? '...'} />
            <KpiTile label="Units sold" value={s?.totalUnits ?? '...'} />
            <KpiTile label="Revenue" value={s ? formatPaise(s.totalRevenue) : '...'} />
            <KpiTile
              label="Sold out products"
              value={s?.soldOutProducts ?? '...'}
              tone={s?.soldOutProducts ? 'bad' : 'default'}
            />
            <KpiTile label="Orders, last minute" value={s?.ordersLastMinute ?? '...'} tone="warn" />
          </div>
        </>
      )}

      <Card title="Hourly sales">
        <Suspense
          fallback={
            <div role="status" className="grid h-72 place-items-center text-sm text-white/50">
              Loading chart...
            </div>
          }
        >
          {hourly.data?.hourlySales.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/50">
              No sales yet. The chart fills in as orders arrive.
            </p>
          ) : (
            <HourlyChart data={hourly.data?.hourlySales ?? []} />
          )}
        </Suspense>
      </Card>

      <Card title="Product performance">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">
              Sell-through, time to sell out and restock advice for each product
            </caption>
            <thead>
              <tr className="text-left text-xs uppercase text-white/50">
                <th scope="col" className="pb-2">
                  Product
                </th>
                <th scope="col" className="pb-2 text-right">
                  Sold
                </th>
                <th scope="col" className="pb-2 pl-4">
                  Sell-through
                </th>
                <th scope="col" className="pb-2">
                  Sold out in
                </th>
                <th scope="col" className="pb-2 text-right">
                  Revenue
                </th>
                <th scope="col" className="pb-2 pl-4">
                  Restock suggestion
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-700">
              {(reports.data?.productReports ?? []).map((r) => (
                <tr key={r.product.id}>
                  <td className="py-2 pr-3">
                    <p className="font-medium">{r.product.name}</p>
                    <p className="text-xs text-white/50">{r.product.sku}</p>
                  </td>
                  <td className="py-2 text-right tabular-nums">{r.unitsSold}</td>
                  <td className="w-44 py-2 pl-4">
                    <div className="flex items-center gap-2">
                      <Bar
                        percent={r.sellThroughPercent}
                        tone={
                          r.sellThroughPercent >= 100
                            ? 'red'
                            : r.sellThroughPercent >= 50
                              ? 'amber'
                              : 'blue'
                        }
                      />
                      <span className="w-12 text-right text-xs tabular-nums">
                        {r.sellThroughPercent}%
                      </span>
                    </div>
                  </td>
                  <td className="py-2 whitespace-nowrap">{formatMinutes(r.minutesToSellOut)}</td>
                  <td className="py-2 text-right tabular-nums">{formatPaise(r.revenue)}</td>
                  <td className="py-2 pl-4">
                    <span className="inline-block rounded-full bg-orbit-600/25 px-3 py-1 text-xs text-orbit-100">
                      {r.restockSuggestion}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
