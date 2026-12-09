import {
  useSyncExternalStore,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ConnectionState, ConnectionStore } from '../apollo/api';

const Ctx = createContext<ConnectionStore | null>(null);
export const ConnectionProvider = Ctx.Provider;

export function useConnection(): ConnectionState {
  const store = useContext(Ctx);
  if (!store) throw new Error('useConnection must be used inside ConnectionProvider');
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

/** True for ~1.2 seconds after `value` CHANGES (never on the first render). Drives the calm highlight on live numbers. */
export function useFlashOnChange(value: unknown): boolean {
  // Comparing with the previous value, not a "first render" flag, so React StrictMode's
  // deliberate double effect run in development cannot trigger a false flash.
  const previous = useRef(value);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1200);
    return () => clearTimeout(t);
  }, [value]);
  return flash;
}
