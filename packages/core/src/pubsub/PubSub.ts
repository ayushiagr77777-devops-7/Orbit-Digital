// The PubSub interface hides how live updates reach browsers.
//  - in-memory (this package): local dev and Fargate, used with native graphql-ws
//  - API Gateway WebSocket + DynamoDB: added in Phase 3 for Lambda
export const Topics = {
  STOCK_UPDATED: 'STOCK_UPDATED',
  LOW_STOCK_ALERT: 'LOW_STOCK_ALERT',
  ORDER_PLACED: 'ORDER_PLACED',
  SALE_STATUS_CHANGED: 'SALE_STATUS_CHANGED',
} as const;
export type Topic = (typeof Topics)[keyof typeof Topics];

export interface PubSub {
  /** Deliver payload to everyone subscribed to topic. Must never throw into business code. */
  publish(topic: Topic, payload: unknown): Promise<void>;
  /** Async stream of payloads for a topic. Used by native graphql-ws. */
  subscribe(topic: Topic): AsyncIterableIterator<unknown>;
}
