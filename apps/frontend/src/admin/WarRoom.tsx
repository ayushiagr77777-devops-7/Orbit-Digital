import { useMutation, useQuery, useSubscription } from '@apollo/client/react';
import { BellRing, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui';
import { useFlashOnChange } from '../hooks/live';
import { useToast } from '../hooks/toast';
import {
  CURRENT_SALE,
  LOW_STOCK_ALERT,
  ORDER_PLACED,
  PRODUCTS,
  RESET_DEMO,
  SALE_SUMMARY,
  STOCK_UPDATED,
  UPDATE_SALE_WINDOW,
  type OrderFeedItem,
  type Product,
} from '../graphql/operations';
import { formatPaise } from '../lib/money';
import { Bar, Card, KpiTile, darkInput, timeOf } from './ui';

function StockRow({ p }: { p: Product }) {
  const flash = useFlashOnChange(p.stock);
  const pct = p.startingStock > 0 ? (p.stock / p.startingStock) * 100 : 0;
  return (
    <tr className={p.isSoldOut ? 'bg-red-950/60' : undefined} data-testid={`stock-row-${p.sku}`}>
      <td className="py-2 pr-3">
        <p className="font-medium">{p.name}</p>
        <p className="text-xs text-white/50">{p.sku}</p>
      </td>
      <td className="py-2 pr-3 text-right">
        <span
          className={`inline-block min-w-10 rounded px-1 font-bold tabular-nums ${flash ? 'flash text-navy-900' : ''}`}
        >
          {p.stock}
        </span>
        <span className="text-xs text-white/50"> / {p.startingStock}</span>
      </td>
      <td className="hidden w-40 py-2 pr-3 sm:table-cell">
        <Bar percent={pct} tone={p.isSoldOut ? 'red' : p.isLowStock ? 'amber' : 'blue'} />
      </td>
      <td className="py-2 text-right">
        {p.isSoldOut ? (
          <span className="rounded bg-red-600 px-2 py-0.5 text-xs font-bold">SOLD OUT</span>
        ) : p.isLowStock ? (
          <span className="pulse-soft rounded bg-amber-500 px-2 py-0.5 text-xs font-bold text-navy-900">
            LOW
          </span>
        ) : (
          <span className="text-xs text-white/50">OK</span>
        )}
      </td>
    </tr>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function SaleWindowEditor() {
  const { data } = useQuery(CURRENT_SALE, { fetchPolicy: 'cache-and-network' });
  const [save, { loading }] = useMutation(UPDATE_SALE_WINDOW);
  const toast = useToast();
  const sale = data?.currentSale;
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  useEffect(() => {
    if (sale) {
      setStart(toLocalInput(sale.startsAt));
      setEnd(toLocalInput(sale.endsAt));
    }
  }, [sale?.startsAt, sale?.endsAt]);

  const submit = async (s = start, e = end) => {
    try {
      await save({
        variables: { startsAt: new Date(s).toISOString(), endsAt: new Date(e).toISOString() },
      });
      toast.push({ tone: 'success', title: 'Sale window updated' });
    } catch (err) {
      toast.push({
        tone: 'danger',
        title: 'Could not update the sale window',
        body: err instanceof Error ? err.message : undefined,
      });
    }
  };
  const startNow = () => {
    const now = new Date(Date.now() - 60_000);
    const later = new Date(now.getTime() + 72 * 3600_000);
    setStart(toLocalInput(now.toISOString()));
    setEnd(toLocalInput(later.toISOString()));
    void submit(toLocalInput(now.toISOString()), toLocalInput(later.toISOString()));
  };

  return (
    <Card
      title="Sale window"
      action={
        sale && (
          <span className="rounded bg-navy-600 px-2 py-0.5 text-xs font-semibold">
            {sale.status}
          </span>
        )
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="starts" className="mb-1 block text-xs text-white/60">
            Starts
          </label>
          <input
            id="starts"
            type="datetime-local"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={darkInput}
          />
        </div>
        <div>
          <label htmlFor="ends" className="mb-1 block text-xs text-white/60">
            Ends
          </label>
          <input
            id="ends"
            type="datetime-local"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className={darkInput}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="amber" loading={loading} disabled={!start || !end}>
            Save window
          </Button>
          <Button
            variant="ghost"
            className="border border-navy-600 text-white hover:bg-navy-700"
            onClick={startNow}
          >
            Start now, 72h
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ResetDemo() {
  const [run, { loading }] = useMutation(RESET_DEMO);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const toast = useToast();
  const go = async () => {
    try {
      await run();
      toast.push({
        tone: 'success',
        title: 'Demo reset',
        body: 'Stock, orders and the sale window are back to the start.',
      });
      setOpen(false);
      setText('');
    } catch {
      toast.push({ tone: 'danger', title: 'Reset failed' });
    }
  };
  return (
    <Card title="Reset demo">
      {!open ? (
        <Button
          variant="ghost"
          className="border border-red-500/60 text-red-300 hover:bg-red-950"
          onClick={() => setOpen(true)}
        >
          <RotateCcw aria-hidden className="size-4" />
          Reset demo...
        </Button>
      ) : (
        <form
          role="alertdialog"
          aria-labelledby="reset-title"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (text === 'RESET') void go();
          }}
        >
          <p id="reset-title" className="text-sm text-white/80">
            This deletes every order and the stock history, and puts stock back to the starting
            numbers. Type <b>RESET</b> to confirm.
          </p>
          <label htmlFor="reset-confirm" className="sr-only">
            Type RESET to confirm
          </label>
          <input
            id="reset-confirm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            className={darkInput}
          />
          <div className="flex gap-2">
            <Button type="submit" variant="danger" loading={loading} disabled={text !== 'RESET'}>
              Reset everything
            </Button>
            <Button
              variant="ghost"
              className="text-white hover:bg-navy-700"
              onClick={() => {
                setOpen(false);
                setText('');
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

export default function WarRoom() {
  const toast = useToast();
  const products = useQuery(PRODUCTS, { fetchPolicy: 'cache-and-network' });
  const summary = useQuery(SALE_SUMMARY, { pollInterval: 15000, fetchPolicy: 'cache-and-network' });
  const [orders, setOrders] = useState<OrderFeedItem[]>([]);
  const [alerts, setAlerts] = useState<(Product & { at: string })[]>([]);

  // Live stock: results merge into the cache by id, so the table below updates by itself.
  useSubscription(STOCK_UPDATED);

  // Refresh the KPI tiles when orders arrive, but at most about once a second under heavy load.
  const lastRefetch = useRef(0);
  useSubscription(ORDER_PLACED, {
    onData: ({ data }) => {
      const o = data.data?.orderPlaced;
      if (!o) return;
      setOrders((cur) => [o, ...cur].slice(0, 30));
      if (Date.now() - lastRefetch.current > 1000) {
        lastRefetch.current = Date.now();
        void summary.refetch();
      }
    },
  });
  useSubscription(LOW_STOCK_ALERT, {
    onData: ({ data }) => {
      const p = data.data?.lowStockAlert;
      if (!p) return;
      setAlerts((cur) => [{ ...p, at: new Date().toISOString() }, ...cur].slice(0, 20));
      toast.push({
        tone: 'danger',
        title: 'Low stock alert',
        body: `${p.name}: only ${p.stock} left`,
      });
    },
  });

  const list = products.data?.products ?? [];
  const soldOut = list.filter((p) => p.isSoldOut).length;
  const low = list.filter((p) => p.isLowStock).length;
  const s = summary.data?.saleSummary;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">War room</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          label="Orders per minute"
          value={s?.ordersLastMinute ?? '...'}
          hint="Last 60 seconds"
          tone="warn"
        />
        <KpiTile
          label="Revenue"
          value={s ? formatPaise(s.totalRevenue) : '...'}
          hint={s ? `${s.totalOrders} orders, ${s.totalUnits} units` : undefined}
        />
        <KpiTile
          label="Sold out"
          value={soldOut}
          hint="Products at zero"
          tone={soldOut ? 'bad' : 'default'}
        />
        <KpiTile
          label="Low stock"
          value={low}
          hint="Below alert threshold"
          tone={low ? 'warn' : 'default'}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card title="Live stock board">
          {products.error && !products.data ? (
            <p role="alert" className="text-red-300">
              Could not load stock.{' '}
              <button className="underline" onClick={() => void products.refetch()}>
                Retry
              </button>
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Live stock for every product</caption>
                <thead>
                  <tr className="text-left text-xs uppercase text-white/50">
                    <th scope="col" className="pb-2">
                      Product
                    </th>
                    <th scope="col" className="pb-2 text-right">
                      Stock
                    </th>
                    <th scope="col" className="hidden pb-2 sm:table-cell">
                      Level
                    </th>
                    <th scope="col" className="pb-2 text-right">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700">
                  {list.map((p) => (
                    <StockRow key={p.id} p={p} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card
            title="Low stock alerts"
            action={<BellRing aria-hidden className="size-4 text-amber-500" />}
          >
            {alerts.length === 0 ? (
              <p className="text-sm text-white/50">
                No alerts yet. They appear when an item crosses its threshold.
              </p>
            ) : (
              <ul className="space-y-2" aria-live="polite">
                {alerts.map((a, i) => (
                  <li
                    key={`${a.id}-${i}`}
                    className="rounded-lg border border-red-500/60 bg-red-950/60 p-2 text-sm"
                  >
                    <p className="font-semibold text-red-200">{a.name}</p>
                    <p className="text-xs text-white/70">
                      Only {a.stock} left (alert at {a.lowStockThreshold}) · {timeOf(a.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Live order feed">
            {orders.length === 0 ? (
              <p className="text-sm text-white/50">Waiting for orders...</p>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-y-auto" aria-live="polite">
                {orders.map((o) => (
                  <li key={o.id} className="rounded-lg bg-navy-900 p-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-medium">{o.email}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-emerald-400">
                        {formatPaise(o.total)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-white/60">
                      {o.lines.map((l) => `${l.quantity} × ${l.product.name}`).join(', ')} ·{' '}
                      {timeOf(o.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <SaleWindowEditor />
          <ResetDemo />
        </div>
      </div>
    </div>
  );
}
