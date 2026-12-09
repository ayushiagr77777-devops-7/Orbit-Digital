import { gql } from '@apollo/client';
import type { TypedDocumentNode } from '@apollo/client';
import type { CategoryEnum } from '../lib/categories';
import type { FailReason } from '../lib/reasons';

export interface Product {
  __typename?: 'Product';
  id: string;
  sku: string;
  name: string;
  category: CategoryEnum;
  imageKey: string;
  mrp: number;
  salePrice: number;
  currentPrice: number;
  discountPercent: number;
  stock: number;
  startingStock: number;
  lowStockThreshold: number;
  maxPerCustomer: number;
  isDoorbuster: boolean;
  isSoldOut: boolean;
  isLowStock: boolean;
}
export interface ProductDetail extends Product {
  description: string;
  highlights: string[];
}
export interface Sale {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  status: 'UPCOMING' | 'LIVE' | 'ENDED';
  serverTime: string;
}

// One fragment, used by queries AND subscriptions, so a live update always carries every
// field the screens show. Apollo then merges it into the cache by id and all screens refresh.
export const PRODUCT_FIELDS = gql`
  fragment ProductFields on Product {
    id
    sku
    name
    category
    imageKey
    mrp
    salePrice
    currentPrice
    discountPercent
    stock
    startingStock
    lowStockThreshold
    maxPerCustomer
    isDoorbuster
    isSoldOut
    isLowStock
  }
`;
const SALE_FIELDS = gql`
  fragment SaleFields on Sale {
    id
    name
    startsAt
    endsAt
    status
    serverTime
  }
`;

type Doc<D, V = Record<string, never>> = TypedDocumentNode<D, V>;

export const PRODUCTS: Doc<{ products: Product[] }> = gql`
  query Products {
    products {
      ...ProductFields
    }
  }
  ${PRODUCT_FIELDS}
`;
export const PRODUCTS_BY_CATEGORY: Doc<{ products: Product[] }, { category: CategoryEnum }> = gql`
  query ProductsByCategory($category: Category) {
    products(category: $category) {
      ...ProductFields
    }
  }
  ${PRODUCT_FIELDS}
`;
export const PRODUCT: Doc<{ product: ProductDetail | null }, { id: string }> = gql`
  query ProductDetail($id: ID!) {
    product(id: $id) {
      ...ProductFields
      description
      highlights
    }
  }
  ${PRODUCT_FIELDS}
`;
export const CURRENT_SALE: Doc<{ currentSale: Sale | null }> = gql`
  query CurrentSale {
    currentSale {
      ...SaleFields
    }
  }
  ${SALE_FIELDS}
`;

export const STOCK_UPDATED: Doc<{ stockUpdated: Product }> = gql`
  subscription StockUpdated {
    stockUpdated {
      ...ProductFields
    }
  }
  ${PRODUCT_FIELDS}
`;
export const SALE_STATUS_CHANGED: Doc<{ saleStatusChanged: Sale }> = gql`
  subscription SaleStatusChanged {
    saleStatusChanged {
      ...SaleFields
    }
  }
  ${SALE_FIELDS}
`;

export interface FailedLine {
  productId: string;
  reason: FailReason;
  available: number | null;
}
export interface OrderResult {
  id: string;
  email: string;
  total: number;
  totalSavings: number;
  createdAt: string;
  lines: {
    quantity: number;
    unitPrice: number;
    product: { id: string; name: string; imageKey: string; mrp: number };
  }[];
}
export interface CheckoutResult {
  status: 'CONFIRMED' | 'REJECTED';
  order: OrderResult | null;
  failedLines: FailedLine[];
}

export const CHECKOUT: Doc<
  { checkout: CheckoutResult },
  {
    input: {
      email: string;
      idempotencyKey: string;
      lines: { productId: string; quantity: number }[];
    };
  }
> = gql`
  mutation Checkout($input: CheckoutInput!) {
    checkout(input: $input) {
      status
      failedLines {
        productId
        reason
        available
      }
      order {
        id
        email
        total
        totalSavings
        createdAt
        lines {
          quantity
          unitPrice
          product {
            id
            name
            imageKey
            mrp
          }
        }
      }
    }
  }
`;

// ---------- admin ----------
export interface OrderFeedItem {
  id: string;
  email: string;
  total: number;
  createdAt: string;
  lines: { quantity: number; product: { name: string } }[];
}
export interface SaleSummary {
  totalOrders: number;
  totalUnits: number;
  totalRevenue: string;
  soldOutProducts: number;
  oversoldUnits: number;
  ordersLastMinute: number;
}
export interface ProductReport {
  product: { id: string; name: string; sku: string };
  unitsSold: number;
  sellThroughPercent: number;
  revenue: string;
  minutesToSellOut: number | null;
  restockSuggestion: string;
}
export interface HourlySales {
  hour: string;
  orders: number;
  units: number;
  revenue: string;
}
export interface StockEvent {
  id: string;
  type: 'SALE' | 'RESTOCK' | 'ADJUSTMENT';
  change: number;
  stockAfter: number;
  createdAt: string;
  product: { name: string; sku: string };
}

export const ORDER_PLACED: Doc<{ orderPlaced: OrderFeedItem }> = gql`
  subscription OrderPlaced {
    orderPlaced {
      id
      email
      total
      createdAt
      lines {
        quantity
        product {
          name
        }
      }
    }
  }
`;
export const LOW_STOCK_ALERT: Doc<{ lowStockAlert: Product }> = gql`
  subscription LowStockAlert {
    lowStockAlert {
      ...ProductFields
    }
  }
  ${PRODUCT_FIELDS}
`;
export const SALE_SUMMARY: Doc<{ saleSummary: SaleSummary }> = gql`
  query SaleSummary {
    saleSummary {
      totalOrders
      totalUnits
      totalRevenue
      soldOutProducts
      oversoldUnits
      ordersLastMinute
    }
  }
`;
export const PRODUCT_REPORTS: Doc<{ productReports: ProductReport[] }> = gql`
  query ProductReports {
    productReports {
      product {
        id
        name
        sku
      }
      unitsSold
      sellThroughPercent
      revenue
      minutesToSellOut
      restockSuggestion
    }
  }
`;
export const HOURLY_SALES: Doc<{ hourlySales: HourlySales[] }> = gql`
  query HourlySales {
    hourlySales {
      hour
      orders
      units
      revenue
    }
  }
`;
export const RECENT_STOCK_EVENTS: Doc<{ recentStockEvents: StockEvent[] }, { limit: number }> = gql`
  query RecentStockEvents($limit: Int) {
    recentStockEvents(limit: $limit) {
      id
      type
      change
      stockAfter
      createdAt
      product {
        name
        sku
      }
    }
  }
`;
export const RESTOCK: Doc<{ restockProduct: Product }, { productId: string; quantity: number }> =
  gql`
    mutation Restock($productId: ID!, $quantity: Int!) {
      restockProduct(productId: $productId, quantity: $quantity) {
        ...ProductFields
      }
    }
    ${PRODUCT_FIELDS}
  `;
export const UPDATE_SALE_WINDOW: Doc<
  { updateSaleWindow: Sale },
  { startsAt: string; endsAt: string }
> = gql`
  mutation UpdateSaleWindow($startsAt: DateTime!, $endsAt: DateTime!) {
    updateSaleWindow(startsAt: $startsAt, endsAt: $endsAt) {
      ...SaleFields
    }
  }
  ${SALE_FIELDS}
`;
export const RESET_DEMO: Doc<{ resetDemo: boolean }> = gql`
  mutation ResetDemo {
    resetDemo
  }
`;
