import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Topic } from '../pubsub/PubSub';
import type { StoredConnection, StoredSubscription, SubscriptionStore } from '../ws/store';

/**
 * One DynamoDB table holds both connections and subscriptions.
 *
 *   Table:  pk (S, hash)  sk (S, range)        TTL attribute: ttl (N, epoch seconds)
 *   GSI "topic-index":  topic (S, hash)  gsi_sk (S, range)     projection: ALL
 *
 *   Connection:    pk = CONN#<connectionId>   sk = CONN
 *   Subscription:  pk = CONN#<connectionId>   sk = SUB#<subscriptionId>   topic = <TOPIC>
 *
 * Only subscription items have a `topic`, so the GSI is sparse: "who is subscribed to
 * STOCK_UPDATED" is one query and never touches connection rows. Terraform creates
 * this exact shape (Phase 4).
 */
const TOPIC_INDEX = 'topic-index';
// API Gateway closes any WebSocket after 2 hours, so rows older than that are junk.
const TTL_SECONDS = 2 * 60 * 60 + 600;
const ttl = () => Math.floor(Date.now() / 1000) + TTL_SECONDS;

export interface DynamoStoreOptions {
  tableName: string;
  region?: string;
  /** Set to DynamoDB Local (http://localhost:8000) in tests. */
  endpoint?: string;
}

export class DynamoSubscriptionStore implements SubscriptionStore {
  private readonly doc: DynamoDBDocumentClient;
  private readonly table: string;

  constructor(opts: DynamoStoreOptions) {
    const client = new DynamoDBClient({
      region: opts.region,
      endpoint: opts.endpoint,
      ...(opts.endpoint ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {}),
    });
    this.doc = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.table = opts.tableName;
  }

  private pk = (connectionId: string) => `CONN#${connectionId}`;

  async putConnection(c: StoredConnection) {
    await this.doc.send(
      new PutCommand({
        TableName: this.table,
        Item: {
          pk: this.pk(c.connectionId),
          sk: 'CONN',
          acked: c.acked,
          isAdmin: c.isAdmin,
          ttl: ttl(),
        },
      }),
    );
  }

  async getConnection(connectionId: string): Promise<StoredConnection | null> {
    const r = await this.doc.send(
      new GetCommand({ TableName: this.table, Key: { pk: this.pk(connectionId), sk: 'CONN' } }),
    );
    return r.Item ? { connectionId, acked: !!r.Item.acked, isAdmin: !!r.Item.isAdmin } : null;
  }

  async addSubscription(s: StoredSubscription) {
    await this.doc.send(
      new PutCommand({
        TableName: this.table,
        Item: {
          pk: this.pk(s.connectionId),
          sk: `SUB#${s.subscriptionId}`,
          gsi_sk: `${s.connectionId}#${s.subscriptionId}`,
          topic: s.topic,
          query: s.query,
          variables: s.variables ? JSON.stringify(s.variables) : undefined,
          operationName: s.operationName ?? undefined,
          isAdmin: s.isAdmin,
          ttl: ttl(),
        },
      }),
    );
  }

  async removeSubscription(connectionId: string, subscriptionId: string) {
    await this.doc.send(
      new DeleteCommand({
        TableName: this.table,
        Key: { pk: this.pk(connectionId), sk: `SUB#${subscriptionId}` },
      }),
    );
  }

  async hasSubscription(connectionId: string, subscriptionId: string) {
    const r = await this.doc.send(
      new GetCommand({
        TableName: this.table,
        Key: { pk: this.pk(connectionId), sk: `SUB#${subscriptionId}` },
      }),
    );
    return !!r.Item;
  }

  async countSubscriptions(connectionId: string) {
    const r = await this.doc.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sub)',
        ExpressionAttributeValues: { ':pk': this.pk(connectionId), ':sub': 'SUB#' },
        Select: 'COUNT',
      }),
    );
    return r.Count ?? 0;
  }

  async listByTopic(topic: Topic): Promise<StoredSubscription[]> {
    const out: StoredSubscription[] = [];
    let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          IndexName: TOPIC_INDEX,
          KeyConditionExpression: 'topic = :t',
          ExpressionAttributeValues: { ':t': topic },
          ExclusiveStartKey: key,
        }),
      );
      for (const i of r.Items ?? []) {
        out.push({
          connectionId: String(i.pk).slice('CONN#'.length),
          subscriptionId: String(i.sk).slice('SUB#'.length),
          topic,
          query: i.query,
          variables: i.variables ? JSON.parse(i.variables) : null,
          operationName: i.operationName ?? null,
          isAdmin: !!i.isAdmin,
        });
      }
      key = r.LastEvaluatedKey;
    } while (key);
    return out;
  }

  async removeConnection(connectionId: string) {
    const keys: { pk: string; sk: string }[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': this.pk(connectionId) },
          ProjectionExpression: 'pk, sk',
          ExclusiveStartKey: start,
        }),
      );
      keys.push(...((r.Items ?? []) as { pk: string; sk: string }[]));
      start = r.LastEvaluatedKey;
    } while (start);

    // BatchWrite accepts at most 25 items per call.
    for (let i = 0; i < keys.length; i += 25) {
      await this.doc.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })),
          },
        }),
      );
    }
  }
}
