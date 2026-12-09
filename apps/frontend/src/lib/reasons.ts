export type FailReason =
  'SOLD_OUT' | 'INSUFFICIENT_STOCK' | 'LIMIT_EXCEEDED' | 'SALE_NOT_LIVE' | 'INVALID_PRODUCT';

/** Friendly, specific wording for each rejection reason (feature #7). */
export function reasonMessage(
  reason: FailReason,
  opts: { available?: number | null; maxPerCustomer?: number } = {},
): string {
  switch (reason) {
    case 'SOLD_OUT':
      return 'Sold out while you were checking out';
    case 'INSUFFICIENT_STOCK':
      return opts.available
        ? `Only ${opts.available} left. Reduce the quantity to ${opts.available} and try again`
        : 'Not enough stock for this quantity';
    case 'LIMIT_EXCEEDED':
      return opts.available === 0
        ? `You have already reached the limit of ${opts.maxPerCustomer ?? 'units'} per customer for this item`
        : `Limit is ${opts.maxPerCustomer ?? opts.available} per customer for this item`;
    case 'SALE_NOT_LIVE':
      return 'The Black Friday sale is not live right now';
    case 'INVALID_PRODUCT':
      return 'This product is no longer available';
  }
}
