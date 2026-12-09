import DataLoader from 'dataloader';
import type { Queryable } from '../db/pool';
import { getActiveSale, getProductsByIds } from '../db/queries';
import type { ProductRow, Sale } from '../domain';

export interface Loaders {
  /** Batches every product lookup in one request into a single SQL query (avoids N+1). */
  product: DataLoader<string, ProductRow | null>;
  /** The active sale, read at most once per request. */
  currentSale: () => Promise<Sale | null>;
}

export function createLoaders(db: Queryable): Loaders {
  const product = new DataLoader<string, ProductRow | null>(async (ids) => {
    const rows = await getProductsByIds(db, [...ids]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((id) => byId.get(id) ?? null);
  });
  let sale: Promise<Sale | null> | undefined;
  return { product, currentSale: () => (sale ??= getActiveSale(db)) };
}
