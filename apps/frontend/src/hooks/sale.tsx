import { useApolloClient } from '@apollo/client/react';
import { useQuery } from '@apollo/client/react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CURRENT_SALE } from '../graphql/operations';
import { statusAt, type SaleStatus } from '../lib/time';

interface SaleState {
  loading: boolean;
  name: string;
  status: SaleStatus | null;
  startsAt: number | null;
  endsAt: number | null;
  /** The current time according to the SERVER, so a wrong phone clock cannot mislead shoppers. */
  serverNow(): number;
}
const Ctx = createContext<SaleState | null>(null);
const MAX_TIMEOUT = 2 ** 31 - 1;

export function SaleProvider({ children }: { children: ReactNode }) {
  const { data, loading } = useQuery(CURRENT_SALE, { fetchPolicy: 'cache-and-network' });
  const client = useApolloClient();
  const sale = data?.currentSale ?? null;

  const startsAt = sale ? Date.parse(sale.startsAt) : null;
  const endsAt = sale ? Date.parse(sale.endsAt) : null;
  // Offset between the server clock and this device, measured when the sale arrived.
  const offset = useMemo(
    () => (sale ? Date.parse(sale.serverTime) - Date.now() : 0),
    [sale?.serverTime],
  );
  const serverNow = useMemo(() => () => Date.now() + offset, [offset]);

  const [status, setStatus] = useState<SaleStatus | null>(null);
  const previous = useRef<SaleStatus | null>(null);

  useEffect(() => {
    if (startsAt === null || endsAt === null) return setStatus(null);
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = serverNow();
      const next = statusAt(startsAt, endsAt, now);
      setStatus(next);
      // Wake up exactly at the next boundary instead of polling every second.
      const boundary = now < startsAt ? startsAt : now < endsAt ? endsAt : null;
      if (boundary !== null) timer = setTimeout(tick, Math.min(MAX_TIMEOUT, boundary - now + 50));
    };
    tick();
    return () => clearTimeout(timer);
  }, [startsAt, endsAt, serverNow]);

  // Prices change when the sale starts or ends, so refetch what is on screen at each flip.
  useEffect(() => {
    if (previous.current && status && previous.current !== status)
      void client.refetchQueries({ include: 'active' });
    previous.current = status;
  }, [status, client]);

  const value = useMemo<SaleState>(
    () => ({
      loading,
      name: sale?.name ?? 'Orbit Black Friday',
      status,
      startsAt,
      endsAt,
      serverNow,
    }),
    [loading, sale?.name, status, startsAt, endsAt, serverNow],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSale(): SaleState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSale must be used inside SaleProvider');
  return c;
}

/** Re-renders once a second with the milliseconds remaining until `target` (server time). */
export function useCountdown(target: number | null, serverNow: () => number): number {
  const [ms, setMs] = useState(() => (target === null ? 0 : target - serverNow()));
  useEffect(() => {
    if (target === null) return;
    const update = () => setMs(Math.max(0, target - serverNow()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [target, serverNow]);
  return ms;
}
