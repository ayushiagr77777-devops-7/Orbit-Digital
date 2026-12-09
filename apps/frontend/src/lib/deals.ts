import type { Product } from '../graphql/operations';

/** The Black Friday discount as a percentage, even before the sale starts (used for sorting and filters). */
export const dealPercent = (p: Pick<Product, 'mrp' | 'salePrice'>) =>
  p.mrp > 0 ? Math.round(((p.mrp - p.salePrice) / p.mrp) * 100) : 0;
