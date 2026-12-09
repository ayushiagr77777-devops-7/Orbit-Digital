// The reports module resolvers talk to this interface only.
//  - LocalReportsClient: runs the SQL in-process (local dev, and inside the Fargate service)
//  - RemoteReportsClient: HTTP call to the Fargate service via the internal ALB (Phase 3)
export interface SaleSummaryDto {
  totalOrders: number;
  totalUnits: number;
  totalRevenue: number;
  soldOutProducts: number;
  oversoldUnits: number;
  ordersLastMinute: number;
}
export interface ProductReportDto {
  productId: string;
  unitsSold: number;
  sellThroughPercent: number;
  revenue: number;
  minutesToSellOut: number | null;
  restockSuggestion: string;
}
export interface HourlySalesDto {
  hour: Date;
  orders: number;
  units: number;
  revenue: number;
}

export interface ReportsClient {
  saleSummary(): Promise<SaleSummaryDto>;
  productReports(): Promise<ProductReportDto[]>;
  hourlySales(): Promise<HourlySalesDto[]>;
}
