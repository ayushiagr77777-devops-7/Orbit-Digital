import { requireAdmin } from '../context/admin';
import type { Ctx } from '../context/context';
import type { OrderLineData } from '../domain';
import { Topics } from '../pubsub/PubSub';
import { checkout } from '../services/checkout';
import { parseCheckoutInput } from '../validation/checkout';
import type { GqlModule } from './types';

export const ordersModule: GqlModule = {
  name: 'orders',
  dependsOn: ['catalog'],
  types: /* GraphQL */ `
    input CartLineInput {
      productId: ID!
      quantity: Int!
    }
    input CheckoutInput {
      email: String!
      idempotencyKey: String!
      lines: [CartLineInput!]!
    }

    type OrderLine {
      product: Product!
      quantity: Int!
      unitPrice: Int!
    }
    type Order {
      id: ID!
      email: String!
      lines: [OrderLine!]!
      total: Int!
      totalSavings: Int!
      createdAt: DateTime!
    }
    type FailedLine {
      productId: ID!
      reason: FailReason!
      "Units that could actually be bought, when that is meaningful"
      available: Int
    }
    type CheckoutResult {
      status: CheckoutStatus!
      order: Order
      failedLines: [FailedLine!]!
    }
  `,
  typeResolvers: {
    OrderLine: {
      // DataLoader batches all lines of all orders in this request into one query.
      product: (l: OrderLineData, _: unknown, ctx: Ctx) => ctx.loaders.product.load(l.productId),
    },
  },
  operations: /* GraphQL */ `
    extend type Mutation {
      checkout(input: CheckoutInput!): CheckoutResult!
    }
    extend type Subscription {
      orderPlaced: Order!
    }
  `,
  operationResolvers: {
    Mutation: {
      checkout: (_: unknown, args: { input: unknown }, ctx: Ctx) =>
        checkout(ctx, parseCheckoutInput(args.input)),
    },
    Subscription: {
      orderPlaced: {
        subscribe: (_: unknown, __: unknown, ctx: Ctx) => {
          requireAdmin(ctx);
          return ctx.pubsub.subscribe(Topics.ORDER_PLACED);
        },
        resolve: (payload: unknown) => payload,
      },
    },
  },
};
