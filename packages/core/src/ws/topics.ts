import type { Topic } from '../pubsub/PubSub';
import { Topics } from '../pubsub/PubSub';

// Which topic feeds which subscription field. A test checks this covers every
// Subscription field in the schema, so adding a subscription without a topic fails CI.
export const TOPIC_BY_FIELD: Record<string, Topic> = {
  stockUpdated: Topics.STOCK_UPDATED,
  lowStockAlert: Topics.LOW_STOCK_ALERT,
  orderPlaced: Topics.ORDER_PLACED,
  saleStatusChanged: Topics.SALE_STATUS_CHANGED,
};

/** Fields only an admin connection may subscribe to. */
export const ADMIN_ONLY_FIELDS = new Set(['orderPlaced']);
