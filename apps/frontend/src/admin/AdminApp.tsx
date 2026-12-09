import { ApolloProvider } from '@apollo/client/react';
import { Boxes, Gauge, LineChart, Lock, Store } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router';
import { createApi, type Api } from '../apollo/api';
import { Logo } from '../brand/Logo';
import { Button } from '../components/ui';
import { SALE_SUMMARY } from '../graphql/operations';
import { ConnectionProvider, useConnection } from '../hooks/live';
import { ToastProvider } from '../hooks/toast';
import { darkInput } from './ui';

const WarRoom = lazy(() => import('./WarRoom'));
const Warehouse = lazy(() => import('./Warehouse'));
const Reports = lazy(() => import('./Reports'));

function TokenGate({ onUnlock }: { onUnlock: (token: string, api: Api) => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    setChecking(true);
    setError('');
    const api = createApi({ adminToken: token.trim() });
    try {
      // Prove the token works before showing the console.
      await api.client.query({ query: SALE_SUMMARY, fetchPolicy: 'network-only' });
      onUnlock(token.trim(), api);
    } catch (err) {
      api.dispose();
      const forbidden = JSON.stringify(err).includes('FORBIDDEN');
      setError(forbidden ? 'That token is not valid.' : 'Could not reach the API. Is it running?');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-navy-900 p-4 text-white">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-navy-700 bg-navy-800 p-6"
      >
        <Logo className="h-10 w-auto" />
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Lock aria-hidden className="size-5 text-amber-500" />
            Operations console
          </h1>
          <p className="mt-1 text-sm text-white/60">
            Enter the admin token. It is kept in memory only and is forgotten when you reload.
          </p>
        </div>
        <div>
          <label htmlFor="token" className="mb-1 block text-xs text-white/60">
            Admin token
          </label>
          <input
            id="token"
            type="password"
            autoComplete="off"
            autoFocus
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? 'token-error' : undefined}
            className={darkInput}
          />
          {error && (
            <p id="token-error" role="alert" className="mt-1 text-sm text-red-300">
              {error}
            </p>
          )}
        </div>
        <Button
          type="submit"
          variant="amber"
          className="w-full"
          loading={checking}
          disabled={!token.trim()}
        >
          Unlock
        </Button>
        <Link to="/" className="block text-center text-sm text-white/60 hover:text-white">
          Back to the shop
        </Link>
      </form>
    </div>
  );
}

function Shell({ onLock }: { onLock: () => void }) {
  const state = useConnection();
  const nav = [
    { to: '/admin/war-room', label: 'War room', icon: Gauge },
    { to: '/admin/warehouse', label: 'Warehouse', icon: Boxes },
    { to: '/admin/reports', label: 'Reports', icon: LineChart },
  ];
  return (
    <div className="min-h-screen bg-navy-900 text-white md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-b border-navy-700 bg-navy-800 md:min-h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-3 p-3 md:flex-col md:items-start md:gap-6 md:p-4">
          <Logo className="h-9 w-auto" />
          <nav aria-label="Admin" className="flex gap-1 md:w-full md:flex-col">
            {nav.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-orbit-600 text-white' : 'text-white/70 hover:bg-navy-700'}`
                }
              >
                <Icon aria-hidden className="size-4" />
                <span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="hidden space-y-2 p-4 md:block">
          <p role="status" className="flex items-center gap-2 text-xs text-white/70">
            <span
              aria-hidden
              className={`size-2 rounded-full ${state === 'connected' ? 'bg-emerald-400' : 'bg-ink-300'}`}
            />
            {state === 'connected' ? 'Live' : 'Reconnecting...'}
          </p>
          <Link to="/" className="flex items-center gap-2 text-sm text-white/70 hover:text-white">
            <Store aria-hidden className="size-4" />
            View shop
          </Link>
          <button
            type="button"
            onClick={onLock}
            className="flex items-center gap-2 text-sm text-white/70 hover:text-white"
          >
            <Lock aria-hidden className="size-4" />
            Lock console
          </button>
        </div>
      </aside>
      <main className="min-w-0 p-4 md:p-6">
        <Suspense
          fallback={
            <p role="status" className="text-white/60">
              Loading...
            </p>
          }
        >
          <Routes>
            <Route index element={<Navigate to="/admin/war-room" replace />} />
            <Route path="war-room" element={<WarRoom />} />
            <Route path="warehouse" element={<Warehouse />} />
            <Route path="reports" element={<Reports />} />
            <Route path="*" element={<Navigate to="/admin/war-room" replace />} />
          </Routes>
        </Suspense>
        <div className="mt-6 flex gap-4 md:hidden">
          <Link to="/" className="text-sm text-white/70">
            View shop
          </Link>
          <button type="button" onClick={onLock} className="text-sm text-white/70">
            Lock console
          </button>
        </div>
      </main>
    </div>
  );
}

/** The token lives only in React state: closing or reloading the tab forgets it. */
export default function AdminApp() {
  const [session, setSession] = useState<{ api: Api } | null>(null);
  const live = useRef<Api | null>(null);
  live.current = session?.api ?? null;
  useEffect(() => () => live.current?.dispose(), []);

  if (!session) return <TokenGate onUnlock={(_t, api) => setSession({ api })} />;
  return (
    <ApolloProvider client={session.api.client}>
      <ConnectionProvider value={session.api.connection}>
        <ToastProvider dark>
          <Shell
            onLock={() => {
              session.api.dispose();
              void session.api.client.clearStore();
              setSession(null);
            }}
          />
        </ToastProvider>
      </ConnectionProvider>
    </ApolloProvider>
  );
}
