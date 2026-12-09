import type { GraphQLSchema } from 'graphql';
import type { Ctx } from '../context/context';
import { log } from '../observability/logger';
import { emitMetric } from '../observability/metrics';
import { executeSubscriptionEvent } from '../ws/execute';
import type { ConnectionSender, SubscriptionStore } from '../ws/store';
import type { PubSub, Topic } from './PubSub';

export interface ApiGatewayPubSubOptions {
  schema: GraphQLSchema;
  store: SubscriptionStore;
  sender: ConnectionSender;
  /** Builds a request context. Called lazily, so it can use the PubSub being constructed. */
  makeCtx: (isAdmin: boolean) => Ctx;
  /** How many messages to send at once. Keeps a large fan-out inside Lambda limits. */
  concurrency?: number;
}

/**
 * PubSub for Lambda. A Lambda cannot hold WebSocket connections open, so instead of
 * pushing to in-memory listeners it looks up who is subscribed (DynamoDB), runs each
 * browser's own selection set against the payload, and sends the result through the
 * API Gateway Management API.
 */
export class ApiGatewayPubSub implements PubSub {
  constructor(private readonly o: ApiGatewayPubSubOptions) {}

  async publish(topic: Topic, payload: unknown): Promise<void> {
    const subs = await this.o.store.listByTopic(topic);
    if (subs.length === 0) return;

    // One context per audience (admin or not) so DataLoaders batch across subscribers.
    const contexts = new Map<boolean, Ctx>();
    const ctxFor = (isAdmin: boolean) => {
      let c = contexts.get(isAdmin);
      if (!c) contexts.set(isAdmin, (c = this.o.makeCtx(isAdmin)));
      return c;
    };

    const gone = new Set<string>();
    let delivered = 0;
    const queue = [...subs];
    const worker = async () => {
      for (let sub = queue.shift(); sub; sub = queue.shift()) {
        try {
          const result = await executeSubscriptionEvent(
            this.o.schema,
            sub,
            payload,
            ctxFor(sub.isAdmin),
          );
          const status = await this.o.sender.send(
            sub.connectionId,
            JSON.stringify({ type: 'next', id: sub.subscriptionId, payload: result }),
          );
          if (status === 'gone') gone.add(sub.connectionId);
          else delivered++;
        } catch (err) {
          // One bad subscriber must never stop delivery to the others.
          log.error('ws_delivery_failed', {
            topic,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(this.o.concurrency ?? 50, subs.length) }, worker),
    );

    // 410 Gone: the browser left without a clean disconnect. Forget it so we stop sending.
    for (const id of gone) await this.o.store.removeConnection(id).catch(() => undefined);
    emitMetric('WsFanoutDelivered', delivered);
    log.info('ws_fanout', { topic, subscribers: subs.length, delivered, stale: gone.size });
  }

  subscribe(): never {
    throw new Error(
      'ApiGatewayPubSub does not stream. Subscriptions are handled by the WebSocket Lambdas.',
    );
  }
}
