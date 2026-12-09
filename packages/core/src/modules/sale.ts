import { requireAdmin } from '../context/admin';
import type { Ctx } from '../context/context';
import { saleStatus, type Sale } from '../domain';
import { Topics } from '../pubsub/PubSub';
import { updateSaleWindow } from '../services/sale';
import type { GqlModule } from './types';

export const saleModule: GqlModule = {
  name: 'sale',
  types: /* GraphQL */ `
    type Sale {
      id: ID!
      name: String!
      startsAt: DateTime!
      endsAt: DateTime!
      status: SaleStatus!
      "Server clock. Clients use it for the countdown so a wrong device clock cannot mislead shoppers."
      serverTime: DateTime!
    }
  `,
  typeResolvers: {
    Sale: {
      // Dates can arrive as strings when a payload went through JSON (WebSocket path).
      status: (s: Sale, _: unknown, ctx: Ctx) =>
        saleStatus({ startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt) }, ctx.now()),
      serverTime: (_: unknown, __: unknown, ctx: Ctx) => ctx.now(),
    },
  },
  operations: /* GraphQL */ `
    extend type Query {
      currentSale: Sale
    }
    extend type Mutation {
      updateSaleWindow(startsAt: DateTime!, endsAt: DateTime!): Sale!
    }
    extend type Subscription {
      saleStatusChanged: Sale!
    }
  `,
  operationResolvers: {
    Query: { currentSale: (_: unknown, __: unknown, ctx: Ctx) => ctx.loaders.currentSale() },
    Mutation: {
      updateSaleWindow: (_: unknown, a: { startsAt: Date; endsAt: Date }, ctx: Ctx) => {
        requireAdmin(ctx);
        return updateSaleWindow(ctx, a.startsAt, a.endsAt);
      },
    },
    Subscription: {
      saleStatusChanged: {
        subscribe: (_: unknown, __: unknown, ctx: Ctx) =>
          ctx.pubsub.subscribe(Topics.SALE_STATUS_CHANGED),
        resolve: (payload: unknown) => payload,
      },
    },
  },
};
