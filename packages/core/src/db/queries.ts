import type { Queryable } from './pool';
import type { OrderData, ProductRow, Sale } from '../domain';

// All SQL lives here so the resolvers stay readable and the SQL is easy to review.

const PRODUCT_COLS = `
  id, sku, name, category, description, highlights, image_key AS "imageKey",
  mrp_paise AS mrp, sale_price_paise AS "salePrice", stock,
  starting_stock AS "startingStock", low_stock_threshold AS "lowStockThreshold",
  max_per_customer AS "maxPerCustomer", is_doorbuster AS "isDoorbuster",
  is_test_product AS "isTestProduct", first_sold_out_at AS "firstSoldOutAt"`;

export const PRODUCT_COLUMNS = PRODUCT_COLS;

export async function listProducts(db: Queryable, category?: string): Promise<ProductRow[]> {
  const r = await db.query<ProductRow>(
    `SELECT ${PRODUCT_COLS} FROM products
      WHERE NOT is_test_product AND ($1::text IS NULL OR category = $1)
      ORDER BY sort_rank, name`,
    [category ?? null],
  );
  return r.rows;
}

export async function getProductsByIds(db: Queryable, ids: string[]): Promise<ProductRow[]> {
  if (ids.length === 0) return [];
  const r = await db.query<ProductRow>(
    `SELECT ${PRODUCT_COLS} FROM products WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  return r.rows;
}

export async function getActiveSale(db: Queryable): Promise<Sale | null> {
  const r = await db.query<Sale>(
    `SELECT id, name, starts_at AS "startsAt", ends_at AS "endsAt"
       FROM sales WHERE is_active LIMIT 1`,
  );
  return r.rows[0] ?? null;
}

export async function getOrder(db: Queryable, id: string): Promise<OrderData | null> {
  const o = await db.query<Omit<OrderData, 'lines'>>(
    `SELECT id, email, total_paise AS total, total_savings_paise AS "totalSavings",
            created_at AS "createdAt" FROM orders WHERE id = $1`,
    [id],
  );
  const order = o.rows[0];
  if (!order) return null;
  const l = await db.query<OrderData['lines'][number]>(
    `SELECT product_id AS "productId", quantity, unit_price_paise AS "unitPrice"
       FROM order_lines WHERE order_id = $1 ORDER BY product_id`,
    [id],
  );
  return { ...order, lines: l.rows };
}

export async function getOrderIdByKey(db: Queryable, key: string): Promise<string | null> {
  const r = await db.query<{ id: string }>('SELECT id FROM orders WHERE idempotency_key = $1', [
    key,
  ]);
  return r.rows[0]?.id ?? null;
}
