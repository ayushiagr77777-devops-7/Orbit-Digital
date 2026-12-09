import type { ReactNode } from 'react';
import { cx } from '../components/ui';

export const Card = ({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <section className={cx('rounded-xl border border-navy-700 bg-navy-800 p-4', className)}>
    {(title || action) && (
      <header className="mb-3 flex items-center justify-between gap-2">
        {title && (
          <h2 className="text-sm font-semibold uppercase tracking-wide text-white/70">{title}</h2>
        )}
        {action}
      </header>
    )}
    {children}
  </section>
);

const tones = {
  default: 'text-white',
  good: 'text-emerald-400',
  warn: 'text-amber-500',
  bad: 'text-red-400',
} as const;
export function KpiTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: keyof typeof tones;
}) {
  return (
    <div className="rounded-xl border border-navy-700 bg-navy-800 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-white/60">{label}</p>
      <p className={cx('mt-1 text-3xl font-extrabold tabular-nums', tones[tone])}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-white/50">{hint}</p>}
    </div>
  );
}

export const darkInput =
  'min-h-11 w-full rounded-lg border border-navy-600 bg-navy-900 px-3 text-sm text-white placeholder:text-white/40';

export function Bar({
  percent,
  tone,
}: {
  percent: number;
  tone: 'blue' | 'amber' | 'red' | 'green';
}) {
  const fill = {
    blue: 'bg-orbit-600',
    amber: 'bg-amber-500',
    red: 'bg-red-500',
    green: 'bg-emerald-500',
  }[tone];
  return (
    <div role="presentation" className="h-2 w-full overflow-hidden rounded-full bg-navy-600">
      <div
        className={cx('h-full rounded-full transition-all duration-700', fill)}
        style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </div>
  );
}

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

export function formatMinutes(m: number | null): string {
  if (m === null) return 'Not sold out';
  if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
