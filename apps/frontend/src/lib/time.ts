const pad = (n: number) => String(n).padStart(2, '0');

/** 8_070_000 -> "02:14:30". Over a day: "2d 02:14:30". Never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${d > 0 ? `${d}d ` : ''}${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Spoken form for screen readers, updated once a minute. */
export function describeDuration(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  const parts = [
    d && `${d} ${d === 1 ? 'day' : 'days'}`,
    h && `${h} ${h === 1 ? 'hour' : 'hours'}`,
    `${m} ${m === 1 ? 'minute' : 'minutes'}`,
  ];
  return parts.filter(Boolean).join(' ');
}

export type SaleStatus = 'UPCOMING' | 'LIVE' | 'ENDED';
export function statusAt(startsAt: number, endsAt: number, now: number): SaleStatus {
  return now < startsAt ? 'UPCOMING' : now >= endsAt ? 'ENDED' : 'LIVE';
}
