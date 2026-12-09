import type { Ctx } from '../context/context';
import { getOrder, getOrderIdByKey, getProductsByIds } from '../db/queries';
import {
  crossedLowStock,
  currentPrice,
  normaliseEmail,
  saleStatus,
  type FailReason,
  type OrderData,
  type OrderLineData,
  type ProductRow,
} from '../domain';
import { emitMetric } from '../observability/metrics';
import type { CheckoutInput } from '../validation/checkout';
import { publishLowStock, publishOrder, publishStock } from './events';

export interface FailedLineData {
  productId: string;
  reason: FailReason;
  available: number | null;
}
export interface CheckoutResultData {
  status: 'CONFIRMED' | 'REJECTED';
  order: OrderData | null;
  failedLines: FailedLineData[];
}

// Thrown inside the transaction to roll everything back (all-or-nothing, feature #23).
class Rejected extends Error {
  constructor(readonly failed: FailedLineData[]) {
    super('checkout rejected');
  }
}

interface Applied {
  product: ProductRow;
  quantity: number;
  stockAfter: number;
}

const rejected = (failedLines: FailedLineData[]): CheckoutResultData => {
  emitMetric('CheckoutRejections', 1);
  return { status: 'REJECTED', order: null, failedLines };
};

export async function checkout(ctx: Ctx, input: CheckoutInput): Promise<CheckoutResultData> {
  const email = normaliseEmail(input.email);

  // Duplicate-order protection (#25), fast path: a key we have already confirmed
  // returns the original order. The unique index below covers the concurrent case.
  const earlier = await getOrderIdByKey(ctx.db, input.idempotencyKey);
  if (earlier) return replay(ctx, earlier);

  // Sale prices exist only during the sale window (#26).
  const sale = await ctx.loaders.currentSale();
  if (!sale || saleStatus(sale, ctx.now()) !== 'LIVE') {
    return rejected(
      input.lines.map((l) => ({
        productId: l.productId,
        reason: 'SALE_NOT_LIVE',
        available: null,
      })),
    );
  }

  // Lock rows in one consistent order (sorted by product id). Two carts that
  // contain the same products then queue up instead of deadlocking (#23).
  const lines = [...input.lines].sort((a, b) => (a.productId < b.productId ? -1 : 1));

  let committed:
    { orderId: string; createdAt: Date; applied: Applied[]; isTest: boolean } | 'replay';
  try {
    committed = await ctx.db.tx(async (tx) => {
      // Claim the idempotency key first. A concurrent request with the same key
      // waits here, then gets zero rows back and replays the winner's order.
      const claim = await tx.query<{ id: string; createdAt: Date }>(
        `INSERT INTO orders (sale_id, email, email_normalised, idempotency_key)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id, created_at AS "createdAt"`,
        [sale.id, input.email.trim(), email, input.idempotencyKey],
      );
      if (claim.rowCount === 0) return 'replay' as const;
      const { id: orderId, createdAt } = claim.rows[0]!;

      const products = new Map(
        (
          await getProductsByIds(
            tx,
            lines.map((l) => l.productId),
          )
        ).map((p) => [p.id, p]),
      );
      const failed: FailedLineData[] = [];
      const applied: Applied[] = [];
      let total = 0;
      let savings = 0;

      for (const line of lines) {
        const p = products.get(line.productId);
        if (!p) {
          failed.push({ productId: line.productId, reason: 'INVALID_PRODUCT', available: null });
          continue;
        }

        // Per-customer limit (#24). Asking for more than the cap in one go can never succeed.
        if (line.quantity > p.maxPerCustomer) {
          failed.push({ productId: p.id, reason: 'LIMIT_EXCEEDED', available: p.maxPerCustomer });
          continue;
        }
        // One atomic upsert: it only adds the units if the new total stays within the cap.
        // Zero rows back means the limit would be exceeded. Done inside the same transaction.
        const limit = await tx.query(
          `INSERT INTO customer_product_totals (sale_id, email_normalised, product_id, units)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (sale_id, email_normalised, product_id) DO UPDATE
             SET units = customer_product_totals.units + EXCLUDED.units, updated_at = now()
             WHERE customer_product_totals.units + EXCLUDED.units <= $5
           RETURNING units`,
          [sale.id, email, p.id, line.quantity, p.maxPerCustomer],
        );
        if (limit.rowCount === 0) {
          const cur = await tx.query<{ units: number }>(
            `SELECT units FROM customer_product_totals
              WHERE sale_id = $1 AND email_normalised = $2 AND product_id = $3`,
            [sale.id, email, p.id],
          );
          failed.push({
            productId: p.id,
            reason: 'LIMIT_EXCEEDED',
            available: Math.max(0, p.maxPerCustomer - (cur.rows[0]?.units ?? 0)),
          });
          continue;
        }

        // NO OVERSELLING (#22). The check and the decrement are ONE statement, so the
        // database serialises concurrent buyers on the row. There is no gap between
        // "is there stock?" and "take stock" for another request to slip into.
        // Zero rows back means there was not enough stock for this line.
        const upd = await tx.query<{ stock: number }>(
          `UPDATE products
              SET stock = stock - $2,
                  first_sold_out_at = CASE WHEN stock - $2 = 0 AND first_sold_out_at IS NULL
                                           THEN now() ELSE first_sold_out_at END,
                  updated_at = now()
            WHERE id = $1 AND stock >= $2
        RETURNING stock`,
          [p.id, line.quantity],
        );
        if (upd.rowCount === 0) {
          const cur = await tx.query<{ stock: number }>(
            'SELECT stock FROM products WHERE id = $1',
            [p.id],
          );
          const stock = cur.rows[0]?.stock ?? 0;
          failed.push({
            productId: p.id,
            reason: stock === 0 ? 'SOLD_OUT' : 'INSUFFICIENT_STOCK',
            available: stock,
          });
          continue;
        }

        const stockAfter = upd.rows[0]!.stock;
        const price = currentPrice(p, 'LIVE');
        total += price * line.quantity;
        savings += (p.mrp - price) * line.quantity;
        applied.push({ product: p, quantity: line.quantity, stockAfter });

        await tx.query(
          `INSERT INTO order_lines (order_id, product_id, quantity, unit_price_paise, mrp_paise_at_sale)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderId, p.id, line.quantity, price, p.mrp],
        );
        // Audit trail (#29): written in the same transaction as the stock change.
        await tx.query(
          `INSERT INTO stock_events (product_id, type, change, stock_after, order_id, actor)
           VALUES ($1, 'SALE', $2, $3, $4, 'shopper')`,
          [p.id, -line.quantity, stockAfter, orderId],
        );
      }

      // All or nothing: one bad line undoes every stock change, limit and audit row above.
      if (failed.length > 0) throw new Rejected(failed);

      const isTest = applied.some((a) => a.product.isTestProduct);
      await tx.query(
        'UPDATE orders SET total_paise = $2, total_savings_paise = $3, is_test_order = $4 WHERE id = $1',
        [orderId, total, savings, isTest],
      );
      return { orderId, createdAt, applied, isTest };
    });
  } catch (err) {
    if (err instanceof Rejected) return rejected(err.failed);
    throw err;
  }

  if (committed === 'replay') {
    const id = await getOrderIdByKey(ctx.db, input.idempotencyKey);
    if (id) return replay(ctx, id);
    // The winning request rolled back after we gave up waiting. Treat as a fresh retry.
    return checkout(ctx, input);
  }

  const order: OrderData = {
    id: committed.orderId,
    email: input.email.trim(),
    createdAt: committed.createdAt,
    total: committed.applied.reduce((s, a) => s + currentPrice(a.product, 'LIVE') * a.quantity, 0),
    totalSavings: committed.applied.reduce(
      (s, a) => s + (a.product.mrp - currentPrice(a.product, 'LIVE')) * a.quantity,
      0,
    ),
    lines: committed.applied.map<OrderLineData>((a) => ({
      productId: a.product.id,
      quantity: a.quantity,
      unitPrice: currentPrice(a.product, 'LIVE'),
    })),
  };
  emitMetric('CheckoutConfirmed', 1);

  // Publish only AFTER the commit, so no screen ever sees a stock number that a rollback would undo.
  if (!committed.isTest) {
    for (const a of committed.applied) {
      const updated: ProductRow = { ...a.product, stock: a.stockAfter };
      await publishStock(ctx, updated);
      // Smart alert (#28): only the order that crosses the threshold raises it.
      if (crossedLowStock(a.stockAfter + a.quantity, a.stockAfter, a.product.lowStockThreshold)) {
        await publishLowStock(ctx, updated);
      }
    }
    await publishOrder(ctx, order);
  }
  return { status: 'CONFIRMED', order, failedLines: [] };
}

async function replay(ctx: Ctx, orderId: string): Promise<CheckoutResultData> {
  const order = await getOrder(ctx.db, orderId);
  return { status: 'CONFIRMED', order, failedLines: [] };
}
