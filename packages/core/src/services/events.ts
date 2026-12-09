import type { Ctx } from '../context/context';
import type { OrderData, ProductRow, Sale } from '../domain';
import { log } from '../observability/logger';
import { Topics } from '../pubsub/PubSub';

// Live updates are best effort. A broken WebSocket layer must never fail or
// slow down a checkout that has already committed, so every publish is guarded.
async function safely(what: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    log.error('publish_failed', { what, error: err instanceof Error ? err.message : String(err) });
  }
}

export const publishStock = (ctx: Ctx, p: ProductRow) =>
  safely('stockUpdated', () => ctx.pubsub.publish(Topics.STOCK_UPDATED, p));

export const publishLowStock = (ctx: Ctx, p: ProductRow) =>
  safely('lowStockAlert', async () => {
    await ctx.pubsub.publish(Topics.LOW_STOCK_ALERT, p);
    await ctx.notifier.lowStock(p);
  });

export const publishOrder = (ctx: Ctx, o: OrderData) =>
  safely('orderPlaced', () => ctx.pubsub.publish(Topics.ORDER_PLACED, o));

export const publishSale = (ctx: Ctx, s: Sale) =>
  safely('saleStatusChanged', () => ctx.pubsub.publish(Topics.SALE_STATUS_CHANGED, s));
