import type { Queryable } from '../db/pool';
import { restockSuggestion } from '../domain';
import type {
  HourlySalesDto,
  ProductReportDto,
  ReportsClient,
  SaleSummaryDto,
} from './ReportsClient';

// Test orders (from deployment smoke tests) are excluded everywhere.

/**
 * How much stock a product ever had available: the starting stock plus every
 * unit added later. This comes from the audit trail, not from a counter the
 * checkout code maintains, so it is independent evidence for the oversell check.
 */
const EVER_AVAILABLE = `
  p.starting_stock + COALESCE((
    SELECT SUM(e.change) FROM stock_events e
     WHERE e.product_id = p.id AND e.type IN ('RESTOCK','ADJUSTMENT') AND e.change > 0
  ), 0)`;

export class LocalReportsClient implements ReportsClient {
  constructor(private readonly db: Queryable) {}

  async saleSummary(): Promise<SaleSummaryDto> {
    const orders = await this.db.query<{
      orders: number;
      units: number;
      revenue: number;
      lastMinute: number;
    }>(`
      SELECT COUNT(*)::int AS orders,
             COALESCE(SUM(o.total_paise), 0)::bigint AS revenue,
             COALESCE((SELECT SUM(l.quantity) FROM order_lines l
                        JOIN orders o2 ON o2.id = l.order_id WHERE NOT o2.is_test_order), 0)::int AS units,
             COUNT(*) FILTER (WHERE o.created_at > now() - interval '1 minute')::int AS "lastMinute"
        FROM orders o WHERE NOT o.is_test_order`);
    const soldOut = await this.db.query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM products WHERE stock = 0 AND NOT is_test_product',
    );
    const oversold = await this.oversoldUnits();
    const o = orders.rows[0]!;
    return {
      totalOrders: o.orders,
      totalUnits: o.units,
      totalRevenue: o.revenue,
      soldOutProducts: soldOut.rows[0]!.n,
      oversoldUnits: oversold,
      ordersLastMinute: o.lastMinute,
    };
  }

  /** Units sold that were never in stock. Must always be 0. */
  /** Units sold that were never in stock. Also run every minute by the oversell-check Lambda. */
  async oversoldUnits(): Promise<number> {
    const r = await this.db.query<{ oversold: number }>(`
      SELECT (
        COALESCE((
          SELECT SUM(GREATEST(0, sold.units - (${EVER_AVAILABLE})))
            FROM products p
            JOIN (SELECT l.product_id, SUM(l.quantity) AS units
                    FROM order_lines l JOIN orders o ON o.id = l.order_id
                   WHERE NOT o.is_test_order GROUP BY l.product_id) sold ON sold.product_id = p.id
           WHERE NOT p.is_test_product
        ), 0)
        + (SELECT COUNT(*) FROM stock_events WHERE stock_after < 0)
      )::int AS oversold`);
    return r.rows[0]!.oversold;
  }

  async productReports(): Promise<ProductReportDto[]> {
    const r = await this.db.query<{
      id: string;
      sold: number;
      available: number;
      revenue: number;
      minutes: number | null;
    }>(`
      SELECT p.id,
             COALESCE(s.units, 0)::int   AS sold,
             (${EVER_AVAILABLE})::int    AS available,
             COALESCE(s.revenue, 0)::bigint AS revenue,
             CASE WHEN p.first_sold_out_at IS NULL OR sale.starts_at IS NULL THEN NULL
                  ELSE GREATEST(0, ROUND(EXTRACT(EPOCH FROM (p.first_sold_out_at - sale.starts_at)) / 60))::int
             END AS minutes
        FROM products p
        LEFT JOIN (SELECT l.product_id, SUM(l.quantity) AS units,
                          SUM(l.quantity::bigint * l.unit_price_paise) AS revenue
                     FROM order_lines l JOIN orders o ON o.id = l.order_id
                    WHERE NOT o.is_test_order GROUP BY l.product_id) s ON s.product_id = p.id
        LEFT JOIN (SELECT starts_at FROM sales WHERE is_active LIMIT 1) sale ON true
       WHERE NOT p.is_test_product
       ORDER BY p.sort_rank, p.name`);
    return r.rows.map((row) => {
      const pct = row.available > 0 ? Math.min(100, (row.sold / row.available) * 100) : 0;
      const sellThroughPercent = Math.round(pct * 10) / 10;
      return {
        productId: row.id,
        unitsSold: row.sold,
        sellThroughPercent,
        revenue: row.revenue,
        minutesToSellOut: row.minutes,
        restockSuggestion: restockSuggestion({
          unitsSold: row.sold,
          sellThroughPercent,
          minutesToSellOut: row.minutes,
        }),
      };
    });
  }

  async hourlySales(): Promise<HourlySalesDto[]> {
    const r = await this.db.query<HourlySalesDto>(`
      SELECT date_trunc('hour', o.created_at) AS hour,
             COUNT(DISTINCT o.id)::int AS orders,
             SUM(l.quantity)::int AS units,
             SUM(l.quantity::bigint * l.unit_price_paise)::bigint AS revenue
        FROM orders o JOIN order_lines l ON l.order_id = o.id
       WHERE NOT o.is_test_order
       GROUP BY 1 ORDER BY 1`);
    return r.rows;
  }
}
