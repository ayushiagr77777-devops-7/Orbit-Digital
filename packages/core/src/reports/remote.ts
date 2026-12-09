import { GraphQLError } from 'graphql';
import { log } from '../observability/logger';
import type {
  HourlySalesDto,
  ProductReportDto,
  ReportsClient,
  SaleSummaryDto,
} from './ReportsClient';

export interface RemoteReportsOptions {
  /** Full URL of the reports service, e.g. http://internal-alb.example.internal/graphql */
  url: string;
  /**
   * Shared service-to-service secret. The Lambda API has already checked the caller
   * is an admin, so it calls the reports service with the same admin token that both
   * services load from Secrets Manager. The internal ALB only accepts the Lambda
   * security group as a second layer.
   */
  adminToken: string;
  timeoutMs?: number;
  /** Replaceable in tests. */
  fetchImpl?: typeof fetch;
}

const unavailable = () =>
  new GraphQLError('Reports are temporarily unavailable', {
    extensions: { code: 'REPORTS_UNAVAILABLE' },
  });

/** Calls the private Fargate reports service over HTTP. Used by the Lambda API. */
export class RemoteReportsClient implements ReportsClient {
  private readonly timeoutMs: number;
  private readonly doFetch: typeof fetch;

  constructor(private readonly opts: RemoteReportsOptions) {
    this.timeoutMs = opts.timeoutMs ?? 5000;
    this.doFetch = opts.fetchImpl ?? fetch;
  }

  async saleSummary(): Promise<SaleSummaryDto> {
    const d = await this.run<{ saleSummary: Record<string, unknown> }>(
      'SaleSummary',
      `query SaleSummary { saleSummary { totalOrders totalUnits totalRevenue soldOutProducts oversoldUnits ordersLastMinute } }`,
    );
    const s = d.saleSummary;
    return {
      totalOrders: Number(s.totalOrders),
      totalUnits: Number(s.totalUnits),
      totalRevenue: Number(s.totalRevenue), // Paise arrives as a decimal string
      soldOutProducts: Number(s.soldOutProducts),
      oversoldUnits: Number(s.oversoldUnits),
      ordersLastMinute: Number(s.ordersLastMinute),
    };
  }

  async productReports(): Promise<ProductReportDto[]> {
    const d = await this.run<{ productReports: Record<string, unknown>[] }>(
      'ProductReports',
      `query ProductReports { productReports { product { id } unitsSold sellThroughPercent revenue minutesToSellOut restockSuggestion } }`,
    );
    return d.productReports.map((r) => ({
      productId: (r.product as { id: string }).id,
      unitsSold: Number(r.unitsSold),
      sellThroughPercent: Number(r.sellThroughPercent),
      revenue: Number(r.revenue),
      minutesToSellOut: r.minutesToSellOut === null ? null : Number(r.minutesToSellOut),
      restockSuggestion: String(r.restockSuggestion),
    }));
  }

  async hourlySales(): Promise<HourlySalesDto[]> {
    const d = await this.run<{ hourlySales: Record<string, unknown>[] }>(
      'HourlySales',
      `query HourlySales { hourlySales { hour orders units revenue } }`,
    );
    return d.hourlySales.map((r) => ({
      hour: new Date(String(r.hour)),
      orders: Number(r.orders),
      units: Number(r.units),
      revenue: Number(r.revenue),
    }));
  }

  /** One retry on a network failure. Reports are read-only, so retrying is safe. */
  private async run<T>(operationName: string, query: string): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.doFetch(this.opts.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-admin-token': this.opts.adminToken },
          body: JSON.stringify({ operationName, query }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        const body = (await res.json()) as {
          data?: T;
          errors?: { message: string; extensions?: { code?: string } }[];
        };
        if (!res.ok || body.errors || !body.data) {
          // Log the real reason, show the client only a generic message.
          log.error('reports_call_failed', {
            operationName,
            status: res.status,
            errors: body.errors?.map((e) => e.extensions?.code ?? e.message),
          });
          throw unavailable();
        }
        return body.data;
      } catch (err) {
        if (err instanceof GraphQLError) throw err; // a real answer from the service: do not retry
        lastError = err;
        log.warn('reports_call_retry', {
          operationName,
          attempt,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    log.error('reports_call_unreachable', {
      operationName,
      error: lastError instanceof Error ? lastError.message : String(lastError),
    });
    throw unavailable();
  }
}
