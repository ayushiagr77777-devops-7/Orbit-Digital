// Plain domain types and pure business functions. No database or GraphQL here,
// so everything in this file is trivial to unit test.

export const CATEGORIES = [
  'SMARTPHONES',
  'LAPTOPS',
  'TVS',
  'AUDIO',
  'GAMING',
  'WEARABLES',
  'SMART_HOME',
  'ACCESSORIES',
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SaleStatus = 'UPCOMING' | 'LIVE' | 'ENDED';
export type FailReason =
  'SOLD_OUT' | 'INSUFFICIENT_STOCK' | 'LIMIT_EXCEEDED' | 'SALE_NOT_LIVE' | 'INVALID_PRODUCT';

export interface Sale {
  id: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
}

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  category: Category;
  description: string;
  highlights: string[];
  imageKey: string;
  mrp: number;
  salePrice: number;
  stock: number;
  startingStock: number;
  lowStockThreshold: number;
  maxPerCustomer: number;
  isDoorbuster: boolean;
  isTestProduct: boolean;
  firstSoldOutAt: Date | null;
}

export interface OrderLineData {
  productId: string;
  quantity: number;
  unitPrice: number;
}
export interface OrderData {
  id: string;
  email: string;
  lines: OrderLineData[];
  total: number;
  totalSavings: number;
  createdAt: Date;
}

export function saleStatus(sale: Pick<Sale, 'startsAt' | 'endsAt'>, now: Date): SaleStatus {
  if (now < sale.startsAt) return 'UPCOMING';
  if (now >= sale.endsAt) return 'ENDED';
  return 'LIVE';
}

/** Sale price applies only while the sale is LIVE. Otherwise the customer pays MRP. */
export function currentPrice(
  p: Pick<ProductRow, 'mrp' | 'salePrice'>,
  status: SaleStatus | null,
): number {
  return status === 'LIVE' ? p.salePrice : p.mrp;
}

export function discountPercent(mrp: number, price: number): number {
  return mrp <= 0 ? 0 : Math.round(((mrp - price) / mrp) * 100);
}

export const isSoldOut = (p: Pick<ProductRow, 'stock'>) => p.stock <= 0;
export const isLowStock = (p: Pick<ProductRow, 'stock' | 'lowStockThreshold'>) =>
  p.stock > 0 && p.stock <= p.lowStockThreshold;

/**
 * Smart low-stock alert (feature #28): true only for the order that moves stock
 * from above the threshold to at-or-below it. Later orders do not alert again.
 */
export function crossedLowStock(before: number, after: number, threshold: number): boolean {
  return before > threshold && after <= threshold;
}

/** Seed rule: 10% of starting stock, never below 5. */
export const lowStockThresholdFor = (startingStock: number) =>
  Math.max(5, Math.ceil(startingStock * 0.1));

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** Plain-English restock advice for next year, used by the reports service. */
export function restockSuggestion(input: {
  unitsSold: number;
  sellThroughPercent: number;
  minutesToSellOut: number | null;
}): string {
  const { unitsSold, sellThroughPercent: pct, minutesToSellOut: mins } = input;
  if (unitsSold === 0) return 'No sales yet. Too early to suggest a stock level.';
  if (mins !== null) {
    if (mins <= 60) return 'Sold out within the first hour. Increase stock by 100% next year.';
    if (mins <= 360) return 'Sold out within 6 hours. Increase stock by 60% next year.';
    return 'Sold out before the sale ended. Increase stock by 30% next year.';
  }
  if (pct >= 85) return 'Nearly sold out. Increase stock by 10% next year.';
  if (pct >= 50) return 'Stock level looks right. Keep the same next year.';
  if (pct >= 20) return 'Sold less than half. Reduce stock by 20% next year.';
  return 'Overstocked. Reduce stock by 40% or more next year.';
}
