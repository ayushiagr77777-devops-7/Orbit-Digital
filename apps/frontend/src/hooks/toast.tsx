import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type Tone = 'info' | 'success' | 'warning' | 'danger';
interface Toast {
  id: number;
  title: string;
  body?: string;
  tone: Tone;
}
interface ToastApi {
  push(t: { title: string; body?: string; tone?: Tone }): void;
}

const Ctx = createContext<ToastApi>({ push: () => undefined });
export const useToast = () => useContext(Ctx);

const toneStyle: Record<Tone, string> = {
  info: 'border-orbit-600 bg-white',
  success: 'border-success-700 bg-white',
  warning: 'border-amber-500 bg-white',
  danger: 'border-danger-600 bg-white',
};
const toneIcon = { info: Info, success: CircleCheck, warning: CircleAlert, danger: CircleAlert };

/** Toasts for live events. Announced politely to screen readers, auto-dismissed after 6 seconds. */
export function ToastProvider({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback<ToastApi['push']>(
    (t) => {
      const id = Date.now() + Math.random();
      setToasts((list) => [...list.slice(-3), { id, tone: 'info', ...t }]);
      setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ push }), [push]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 sm:bottom-6 sm:items-end sm:px-6"
      >
        {toasts.map((t) => {
          const Icon = toneIcon[t.tone];
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border-l-4 p-3 shadow-lg ${dark ? 'bg-navy-800 text-white border-amber-500' : toneStyle[t.tone] + ' text-ink-900'}`}
            >
              <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.body && (
                  <p className={`text-sm ${dark ? 'text-white/70' : 'text-ink-600'}`}>{t.body}</p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="rounded p-1 opacity-60 hover:opacity-100"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
