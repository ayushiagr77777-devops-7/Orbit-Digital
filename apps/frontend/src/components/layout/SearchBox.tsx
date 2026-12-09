import { useQuery } from '@apollo/client/react';
import { Search } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { PRODUCTS } from '../../graphql/operations';
import { categoryById } from '../../lib/categories';
import { formatPaise } from '../../lib/money';

/** Searches the products already loaded in the browser, by name and by category (client-side). */
export function SearchBox({ className = '' }: { className?: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const navigate = useNavigate();
  const { data } = useQuery(PRODUCTS);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (term.length < 2) return [];
    return (data?.products ?? [])
      .filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          (categoryById(p.category)?.label ?? '').toLowerCase().includes(term),
      )
      .slice(0, 6);
  }, [q, data]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <form
      role="search"
      onSubmit={submit}
      className={`relative ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor="site-search" className="sr-only">
        Search Orbit Digital
      </label>
      <div className="flex overflow-hidden rounded-lg bg-white">
        <input
          id="site-search"
          type="search"
          value={q}
          autoComplete="off"
          placeholder="Search phones, laptops, TVs and more"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          className="min-h-11 w-full px-3 text-sm text-ink-900 placeholder:text-ink-600"
        />
        <button
          type="submit"
          aria-label="Search"
          className="grid w-12 place-items-center bg-amber-500 text-navy-900 hover:bg-amber-600"
        >
          <Search className="size-5" />
        </button>
      </div>
      {open && results.length > 0 && (
        <ul
          id={listId}
          className="absolute inset-x-0 top-12 z-40 overflow-hidden rounded-lg bg-white text-ink-900 shadow-xl"
        >
          {results.map((p) => (
            <li key={p.id}>
              <Link
                to={`/p/${p.id}`}
                onClick={() => {
                  setOpen(false);
                  setQ('');
                }}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-orbit-50"
              >
                <span className="truncate font-medium">{p.name}</span>
                <span className="shrink-0 text-xs text-ink-600">
                  {categoryById(p.category)?.label} · {formatPaise(p.currentPrice)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
