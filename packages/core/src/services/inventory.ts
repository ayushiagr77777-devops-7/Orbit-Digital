import type { Ctx } from '../context/context';
import { getProductsByIds } from '../db/queries';
import { badInput, notFound } from '../errors';
import { restockSchema } from '../validation/checkout';
import type { ProductRow, Sale } from '../domain';
import { publishSale, publishStock } from './events';

export interface StockEventData {
  id: number;
  productId: string;
  type: 'SALE' | 'RESTOCK' | 'ADJUSTMENT';
  change: number;
  stockAfter: number;
  createdAt: Date;
}

export async function restockProduct(
  ctx: Ctx,
  productId: string,
  quantity: number,
): Promise<ProductRow> {
  const parsed = restockSchema.safeParse({ productId, quantity });
  if (!parsed.success)
    throw badInput('Restock needs a valid product id and a quantity from 1 to 100000');

  const updated = await ctx.db.tx(async (tx) => {
    const r = await tx.query<{ stock: number }>(
      'UPDATE products SET stock = stock + $2, updated_at = now() WHERE id = $1 RETURNING stock',
      [productId, quantity],
    );
    if (r.rowCount === 0) throw notFound('Product not found');
    await tx.query(
      `INSERT INTO stock_events (product_id, type, change, stock_after, actor)
       VALUES ($1, 'RESTOCK', $2, $3, 'admin')`,
      [productId, quantity, r.rows[0]!.stock],
    );
    return (await getProductsByIds(tx, [productId]))[0]!;
  });
  // Every open screen updates, and a sold-out item comes back (#14, #27).
  await publishStock(ctx, updated);
  return updated;
}

export async function recentStockEvents(ctx: Ctx, limit: number): Promise<StockEventData[]> {
  // Server-side cap: a client must not be able to ask for the whole table.
  const capped = Math.min(Math.max(1, Math.trunc(limit)), 200);
  const r = await ctx.db.query<StockEventData>(
    `SELECT id, product_id AS "productId", type, change, stock_after AS "stockAfter",
            created_at AS "createdAt"
       FROM stock_events ORDER BY created_at DESC, id DESC LIMIT $1`,
    [capped],
  );
  return r.rows;
}

/** Puts stock, orders and the sale window back to the starting state so the demo can repeat. */
export async function resetDemo(ctx: Ctx): Promise<void> {
  await ctx.db.tx(async (tx) => {
    await tx.query('DELETE FROM customer_product_totals');
    await tx.query('DELETE FROM stock_events');
    await tx.query('DELETE FROM orders'); // order_lines go with them (ON DELETE CASCADE)
    await tx.query(
      'UPDATE products SET stock = starting_stock, first_sold_out_at = NULL, updated_at = now()',
    );
    await tx.query(
      `UPDATE sales SET starts_at = $1, ends_at = $1::timestamptz + interval '72 hours',
              updated_at = now() WHERE is_active`,
      [ctx.now()],
    );
  });
  const products = await ctx.db.query<{ id: string }>(
    'SELECT id FROM products WHERE NOT is_test_product',
  );
  for (const p of await getProductsByIds(
    ctx.db,
    products.rows.map((r) => r.id),
  ))
    await publishStock(ctx, p);
  const sale = await ctx.db.query<Sale>(
    'SELECT id, name, starts_at AS "startsAt", ends_at AS "endsAt" FROM sales WHERE is_active',
  );
  if (sale.rows[0]) await publishSale(ctx, sale.rows[0]);
}
