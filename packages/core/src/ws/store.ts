import type { Topic } from '../pubsub/PubSub';

export interface StoredConnection {
  connectionId: string;
  acked: boolean;
  isAdmin: boolean;
}

export interface StoredSubscription {
  connectionId: string;
  subscriptionId: string;
  topic: Topic;
  query: string;
  variables: Record<string, unknown> | null;
  operationName: string | null;
  /** Copied from the connection at subscribe time so publishing needs no second lookup. */
  isAdmin: boolean;
}

/** Where WebSocket connections and subscriptions live: DynamoDB in AWS, memory in tests. */
export interface SubscriptionStore {
  putConnection(c: StoredConnection): Promise<void>;
  getConnection(connectionId: string): Promise<StoredConnection | null>;
  addSubscription(s: StoredSubscription): Promise<void>;
  removeSubscription(connectionId: string, subscriptionId: string): Promise<void>;
  countSubscriptions(connectionId: string): Promise<number>;
  hasSubscription(connectionId: string, subscriptionId: string): Promise<boolean>;
  listByTopic(topic: Topic): Promise<StoredSubscription[]>;
  /** Removes the connection and every subscription it owns. */
  removeConnection(connectionId: string): Promise<void>;
}

export class InMemorySubscriptionStore implements SubscriptionStore {
  private conns = new Map<string, StoredConnection>();
  private subs = new Map<string, StoredSubscription>();
  private key = (c: string, s: string) => `${c}#${s}`;

  async putConnection(c: StoredConnection) {
    this.conns.set(c.connectionId, { ...c });
  }
  async getConnection(id: string) {
    return this.conns.get(id) ?? null;
  }
  async addSubscription(s: StoredSubscription) {
    this.subs.set(this.key(s.connectionId, s.subscriptionId), { ...s });
  }
  async removeSubscription(c: string, s: string) {
    this.subs.delete(this.key(c, s));
  }
  async hasSubscription(c: string, s: string) {
    return this.subs.has(this.key(c, s));
  }
  async countSubscriptions(c: string) {
    return [...this.subs.values()].filter((s) => s.connectionId === c).length;
  }
  async listByTopic(topic: Topic) {
    return [...this.subs.values()].filter((s) => s.topic === topic);
  }
  async removeConnection(id: string) {
    this.conns.delete(id);
    for (const [k, s] of this.subs) if (s.connectionId === id) this.subs.delete(k);
  }
}

/** Sends a text frame to one browser. "gone" means the connection no longer exists (HTTP 410). */
export interface ConnectionSender {
  send(connectionId: string, data: string): Promise<'ok' | 'gone'>;
  close(connectionId: string): Promise<void>;
}
