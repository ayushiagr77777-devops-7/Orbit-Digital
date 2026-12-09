import { requireAdmin } from '../context/admin';
import type { Ctx } from '../context/context';
import { Topics } from '../pubsub/PubSub';
import {
  recentStockEvents,
  resetDemo,
  restockProduct,
  type StockEventData,
} from '../services/inventory';
import type { GqlModule } from './types';

export const inventoryModule: GqlModule = {
  name: 'inventory',
  dependsOn: ['catalog'],
  types: /* GraphQL */ `
    type StockEvent {
      id: ID!
      product: Product!
      type: StockEventType!
      change: Int!
      stockAfter: Int!
      createdAt: DateTime!
    }
  `,
  typeResolvers: {
    StockEvent: {
      product: (e: StockEventData, _: unknown, ctx: Ctx) => ctx.loaders.product.load(e.productId),
    },
  },
  operations: /* GraphQL */ `
    extend type Query {
      recentStockEvents(limit: Int = 50): [StockEvent!]!
    }
    extend type Mutation {
      restockProduct(productId: ID!, quantity: Int!): Product!
      resetDemo: Boolean!
    }
    extend type Subscription {
      stockUpdated: Product!
      lowStockAlert: Product!
    }
  `,
  operationResolvers: {
    Query: {
      recentStockEvents: (_: unknown, a: { limit?: number }, ctx: Ctx) => {
        requireAdmin(ctx);
        return recentStockEvents(ctx, a.limit ?? 50);
      },
    },
    Mutation: {
      restockProduct: (_: unknown, a: { productId: string; quantity: number }, ctx: Ctx) => {
        requireAdmin(ctx);
        return restockProduct(ctx, a.productId, a.quantity);
      },
      resetDemo: async (_: unknown, __: unknown, ctx: Ctx) => {
        requireAdmin(ctx);
        await resetDemo(ctx);
        return true;
      },
    },
    Subscription: {
      stockUpdated: {
        subscribe: (_: unknown, __: unknown, ctx: Ctx) =>
          ctx.pubsub.subscribe(Topics.STOCK_UPDATED),
        resolve: (p: unknown) => p,
      },
      lowStockAlert: {
        subscribe: (_: unknown, __: unknown, ctx: Ctx) =>
          ctx.pubsub.subscribe(Topics.LOW_STOCK_ALERT),
        resolve: (p: unknown) => p,
      },
    },
  },
};
