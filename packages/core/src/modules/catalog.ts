import type { Ctx } from '../context/context';
import { listProducts } from '../db/queries';
import {
  currentPrice,
  discountPercent,
  isLowStock,
  isSoldOut,
  saleStatus,
  type ProductRow,
  type SaleStatus,
} from '../domain';
import type { GqlModule } from './types';

async function status(ctx: Ctx): Promise<SaleStatus | null> {
  const sale = await ctx.loaders.currentSale();
  return sale ? saleStatus(sale, ctx.now()) : null;
}

export const catalogModule: GqlModule = {
  name: 'catalog',
  types: /* GraphQL */ `
    type Product {
      id: ID!
      sku: String!
      name: String!
      category: Category!
      description: String!
      highlights: [String!]!
      imageKey: String!
      "Maximum retail price in paise"
      mrp: Int!
      "Black Friday price in paise"
      salePrice: Int!
      "salePrice while the sale is LIVE, otherwise mrp"
      currentPrice: Int!
      discountPercent: Int!
      stock: Int!
      startingStock: Int!
      lowStockThreshold: Int!
      maxPerCustomer: Int!
      isDoorbuster: Boolean!
      isSoldOut: Boolean!
      isLowStock: Boolean!
    }
  `,
  typeResolvers: {
    Product: {
      currentPrice: async (p: ProductRow, _: unknown, ctx: Ctx) =>
        currentPrice(p, await status(ctx)),
      discountPercent: async (p: ProductRow, _: unknown, ctx: Ctx) =>
        discountPercent(p.mrp, currentPrice(p, await status(ctx))),
      isSoldOut: (p: ProductRow) => isSoldOut(p),
      isLowStock: (p: ProductRow) => isLowStock(p),
    },
  },
  operations: /* GraphQL */ `
    extend type Query {
      products(category: Category): [Product!]!
      product(id: ID!): Product
    }
  `,
  operationResolvers: {
    Query: {
      products: async (_: unknown, args: { category?: string }, ctx: Ctx) => {
        const rows = await listProducts(ctx.db, args.category);
        for (const r of rows) ctx.loaders.product.prime(r.id, r);
        return rows;
      },
      product: (_: unknown, args: { id: string }, ctx: Ctx) =>
        // A malformed id is simply "not found", not a database error.
        /^[0-9a-f-]{36}$/i.test(args.id) ? ctx.loaders.product.load(args.id) : null,
    },
  },
};
