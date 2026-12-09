import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';

/** A horizontally scrolling row of cards, with arrow buttons on larger screens. */
export function ProductRail({
  title,
  subtitle,
  to,
  children,
  icon,
}: {
  title: string;
  subtitle?: string;
  to?: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="relative" aria-label={title}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-ink-900">
            {icon}
            {title}
          </h2>
          {subtitle && <p className="text-sm text-ink-600">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {to && (
            <Link to={to} className="text-sm font-semibold text-orbit-600 hover:underline">
              View all
            </Link>
          )}
          <button
            type="button"
            aria-label={`Scroll ${title} left`}
            onClick={() => scroll(-1)}
            className="hidden size-9 place-items-center rounded-full border border-ink-300 bg-white hover:bg-canvas md:grid"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label={`Scroll ${title} right`}
            onClick={() => scroll(1)}
            className="hidden size-9 place-items-center rounded-full border border-ink-300 bg-white hover:bg-canvas md:grid"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div
        ref={ref}
        className="hide-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"
      >
        {children}
      </div>
    </section>
  );
}

export const RailItem = ({ children }: { children: ReactNode }) => (
  <div className="w-[190px] shrink-0 snap-start sm:w-[220px]">{children}</div>
);
