import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { HourlySales } from '../graphql/operations';
import { formatPaise } from '../lib/money';

/** Loaded lazily by the Reports page so the chart library never weighs down the shop. */
export default function HourlyChart({ data }: { data: HourlySales[] }) {
  const rows = data.map((h) => ({
    label:
      new Date(h.hour).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        hour12: false,
      }) + ':00',
    units: h.units,
    orders: h.orders,
    revenue: h.revenue,
  }));
  const peak = rows.reduce(
    (m, r) => (r.units > m.units ? r : m),
    rows[0] ?? { label: '', units: 0 },
  );
  return (
    <div>
      {rows.length > 0 && (
        <p className="mb-2 text-sm text-white/70">
          Rush peaked at <b className="text-amber-500">{peak.label}</b> with {peak.units} units.
        </p>
      )}
      <div role="img" aria-label="Bar chart of units sold per hour" className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="#2c3760" vertical={false} />
            <XAxis dataKey="label" stroke="#9aa4c7" tick={{ fontSize: 11 }} />
            <YAxis stroke="#9aa4c7" tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                background: '#0B1026',
                border: '1px solid #2c3760',
                borderRadius: 8,
                color: '#fff',
              }}
              cursor={{ fill: '#ffffff10' }}
              formatter={(v, name) => [v as number, name === 'units' ? 'Units' : String(name)]}
              labelFormatter={(l, p) =>
                `${l} · ${p?.[0]?.payload.orders ?? 0} orders · ${formatPaise(p?.[0]?.payload.revenue ?? 0)}`
              }
            />
            <Bar dataKey="units" fill="#FFB020" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
