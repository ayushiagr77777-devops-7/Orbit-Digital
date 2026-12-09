import { CircleAlert, Minus, PackageOpen, Plus } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'amber' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-orbit-600 text-white hover:bg-orbit-700 disabled:bg-ink-300',
  amber: 'bg-amber-500 text-navy-900 hover:bg-amber-600 disabled:bg-ink-300 disabled:text-ink-600',
  secondary:
    'border border-orbit-600 text-orbit-600 bg-white hover:bg-orbit-50 disabled:border-ink-300 disabled:text-ink-600',
  ghost: 'text-ink-900 hover:bg-ink-300/40',
  danger: 'bg-danger-600 text-white hover:bg-danger-700 disabled:bg-ink-300',
};

export function Button({
  variant = 'primary',
  className,
  loading,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
    >
      {loading && (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}

const badgeTone = {
  amber: 'bg-amber-500 text-navy-900',
  red: 'bg-danger-600 text-white',
  redSoft: 'bg-danger-50 text-danger-700',
  green: 'bg-success-50 text-success-700',
  blue: 'bg-orbit-50 text-orbit-700',
  navy: 'bg-navy-900 text-white',
  grey: 'bg-ink-300/50 text-ink-900',
} as const;
export function Badge({
  tone = 'grey',
  className,
  children,
}: {
  tone?: keyof typeof badgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold',
        badgeTone[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cx('skeleton rounded-md', className)} />
);

export function ProgressBar({
  percent,
  tone = 'blue',
  label,
}: {
  percent: number;
  tone?: 'blue' | 'amber' | 'red' | 'green';
  label: string;
}) {
  const p = Math.max(0, Math.min(100, percent));
  const fill = {
    blue: 'bg-orbit-600',
    amber: 'bg-amber-500',
    red: 'bg-danger-600',
    green: 'bg-success-700',
  }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p)}
      className="h-2 w-full overflow-hidden rounded-full bg-ink-300/50"
    >
      <div
        className={cx('h-full rounded-full transition-all duration-700', fill)}
        style={{ width: `${p}%` }}
      />
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  dark,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  dark?: boolean;
}) {
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-col items-center gap-3 rounded-xl p-8 text-center',
        dark ? 'bg-navy-800 text-white' : 'bg-white shadow-card',
      )}
    >
      <CircleAlert aria-hidden className="size-9 text-danger-600" />
      <h2 className="text-lg font-semibold">{title}</h2>
      {message && (
        <p className={cx('max-w-md text-sm', dark ? 'text-white/70' : 'text-ink-600')}>{message}</p>
      )}
      {onRetry && (
        <Button variant={dark ? 'amber' : 'primary'} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-white p-10 text-center shadow-card">
      <PackageOpen aria-hidden className="size-10 text-ink-600" />
      <h2 className="text-lg font-semibold">{title}</h2>
      {message && <p className="max-w-md text-sm text-ink-600">{message}</p>}
      {action}
    </div>
  );
}

/** Quantity stepper with a hard cap (maxPerCustomer or stock, whichever is lower). */
export function Stepper({
  value,
  max,
  onChange,
  label,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div
      className="inline-flex items-center rounded-lg border border-ink-300 bg-white"
      role="group"
      aria-label={`Quantity for ${label}`}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        className="grid size-11 place-items-center rounded-l-lg hover:bg-canvas disabled:opacity-40"
      >
        <Minus className="size-4" />
      </button>
      <span aria-live="polite" className="w-10 text-center text-sm font-semibold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="grid size-11 place-items-center rounded-r-lg hover:bg-canvas disabled:opacity-40"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}
