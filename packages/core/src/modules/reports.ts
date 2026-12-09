import { requireAdmin } from '../context/admin';
import type { Ctx } from '../context/context';
import type { ProductReportDto } from '../reports/ReportsClient';
import type { GqlModule } from './types';

export const reportsModule: GqlModule = {
  name: 'reports',
  dependsOn: ['catalog'],
  types: /* GraphQL */ `
    type ProductReport {
      product: Product!
      unitsSold: Int!
      sellThroughPercent: Float!
      revenue: Paise!
      minutesToSellOut: Int
      restockSuggestion: String!
    }
    type HourlySales {
      hour: DateTime!
      orders: Int!
      units: Int!
      revenue: Paise!
    }
    type SaleSummary {
      totalOrders: Int!
      totalUnits: Int!
      totalRevenue: Paise!
      soldOutProducts: Int!
      "Units sold that were never in stock. Must always be 0."
      oversoldUnits: Int!
      ordersLastMinute: Int!
    }
  `,
  typeResolvers: {
    ProductReport: {
      product: (r: ProductReportDto, _: unknown, ctx: Ctx) => ctx.loaders.product.load(r.productId),
    },
  },
  operations: /* GraphQL */ `
    extend type Query {
      saleSummary: SaleSummary!
      productReports: [ProductReport!]!
      hourlySales: [HourlySales!]!
    }
  `,
  // The same resolvers run in Lambda (RemoteReportsClient) and in Fargate (LocalReportsClient).
  // Only the client behind ctx.reports differs. That is the "one codebase, two runtimes" idea.
  operationResolvers: {
    Query: {
      saleSummary: (_: unknown, __: unknown, ctx: Ctx) => (
        requireAdmin(ctx),
        ctx.reports.saleSummary()
      ),
      productReports: (_: unknown, __: unknown, ctx: Ctx) => (
        requireAdmin(ctx),
        ctx.reports.productReports()
      ),
      hourlySales: (_: unknown, __: unknown, ctx: Ctx) => (
        requireAdmin(ctx),
        ctx.reports.hourlySales()
      ),
    },
  },
};
