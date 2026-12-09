import type { ProductRow } from './domain';
import { log } from './observability/logger';

/** Sends the low-stock email. The SNS implementation arrives in Phase 3. */
export interface Notifier {
  lowStock(product: ProductRow): Promise<void>;
}

export const logNotifier: Notifier = {
  async lowStock(p) {
    log.warn('low_stock_alert', { sku: p.sku, stock: p.stock, threshold: p.lowStockThreshold });
  },
};
