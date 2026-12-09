import type { Queryable } from '../db/pool';
import { lowStockThresholdFor } from '../domain';
import { CATALOGUE, SMOKE_TEST_PRODUCT_ID } from './catalogue';

const toPaise = (rupees: number) => Math.round(rupees * 100);

export interface SeedOptions {
  /** When the sale starts. Defaults to now. */
  saleStartsAt?: Date;
  saleHours?: number;
}

/**
 * Idempotent: running it again updates descriptions and prices but NEVER touches
 * stock, so re-running the seed during a live sale cannot undo real sales.
 * (Use the resetDemo mutation to put stock back.)
 */
export async function seed(
  db: Queryable,
  opts: SeedOptions = {},
): Promise<{ products: number; saleCreated: boolean }> {
  let rank = 0;
  for (const p of CATALOGUE) {
    const maxPerCustomer = p.isTest ? 10 : p.doorbuster ? 1 : 2;
    await db.query(
      `INSERT INTO products
         (id, sku, name, category, description, highlights, image_key, mrp_paise, sale_price_paise,
          stock, starting_stock, low_stock_threshold, max_per_customer, is_doorbuster,
          is_test_product, sort_rank)
       VALUES (COALESCE($15::uuid, gen_random_uuid()),
               $1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (sku) DO UPDATE SET
         name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description,
         highlights = EXCLUDED.highlights, image_key = EXCLUDED.image_key,
         mrp_paise = EXCLUDED.mrp_paise, sale_price_paise = EXCLUDED.sale_price_paise,
         low_stock_threshold = EXCLUDED.low_stock_threshold,
         max_per_customer = EXCLUDED.max_per_customer, is_doorbuster = EXCLUDED.is_doorbuster,
         sort_rank = EXCLUDED.sort_rank, updated_at = now()`,
      [
        p.sku,
        p.name,
        p.category,
        p.description,
        p.highlights,
        p.imageKey,
        toPaise(p.mrp),
        toPaise(p.salePrice),
        p.stock,
        lowStockThresholdFor(p.stock),
        maxPerCustomer,
        p.doorbuster,
        !!p.isTest,
        rank++,
        // The hidden smoke-test item gets a fixed id so deployment checks can buy it.
        p.isTest ? SMOKE_TEST_PRODUCT_ID : null,
      ],
    );
  }

  const start = opts.saleStartsAt ?? new Date();
  const hours = opts.saleHours ?? 72;
  const sale = await db.query(
    `INSERT INTO sales (name, starts_at, ends_at, is_active)
     SELECT 'Orbit Black Friday 2026', $1::timestamptz, $1::timestamptz + make_interval(hours => $2), true
      WHERE NOT EXISTS (SELECT 1 FROM sales WHERE is_active)`,
    [start, hours],
  );
  return { products: CATALOGUE.length, saleCreated: (sale.rowCount ?? 0) > 0 };
}
