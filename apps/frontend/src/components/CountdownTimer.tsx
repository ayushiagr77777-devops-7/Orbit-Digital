import { useEffect, useState } from 'react';
import { useCountdown, useSale } from '../hooks/sale';
import { describeDuration, formatCountdown } from '../lib/time';
import { cx } from './ui';

/**
 * Counts down to `target` (server time). The visible digits tick every second but are
 * hidden from screen readers (aria-live off). A separate visually hidden line is updated
 * once a minute, so assistive tech announces progress without chattering every second.
 */
export function CountdownTimer({
  target,
  label,
  className,
}: {
  target: number | null;
  label: string;
  className?: string;
}) {
  const { serverNow } = useSale();
  const ms = useCountdown(target, serverNow);
  const [spoken, setSpoken] = useState('');
  const minute = Math.floor(ms / 60000);
  useEffect(() => setSpoken(`${label} ${describeDuration(ms)}`), [minute, label]);
  return (
    <>
      <span
        role="timer"
        aria-live="off"
        aria-label={label}
        className={cx('tabular-nums', className)}
      >
        {formatCountdown(ms)}
      </span>
      <span aria-live="polite" className="sr-only-live">
        {spoken}
      </span>
    </>
  );
}
