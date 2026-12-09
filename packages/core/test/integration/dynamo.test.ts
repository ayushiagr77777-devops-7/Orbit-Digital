import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  UpdateTimeToLiveCommand,
} from '@aws-sdk/client-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DynamoSubscriptionStore } from '../../src/aws';

// Runs only when DynamoDB Local is up:
//   docker compose --profile aws-local up -d dynamodb
//   DYNAMODB_ENDPOINT=http://localhost:8000 npx vitest run test/integration/dynamo.test.ts
const endpoint = process.env.DYNAMODB_ENDPOINT;
const table = `orbit-test-${Date.now()}`;

describe.skipIf(!endpoint)('DynamoSubscriptionStore against DynamoDB Local', () => {
  const client = new DynamoDBClient({
    region: 'ap-south-1',
    endpoint,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  const store = new DynamoSubscriptionStore({ tableName: table, region: 'ap-south-1', endpoint });

  beforeAll(async () => {
    // The exact table shape Terraform will create in Phase 4.
    await client.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [
          { AttributeName: 'pk', AttributeType: 'S' },
          { AttributeName: 'sk', AttributeType: 'S' },
          { AttributeName: 'topic', AttributeType: 'S' },
          { AttributeName: 'gsi_sk', AttributeType: 'S' },
        ],
        KeySchema: [
          { AttributeName: 'pk', KeyType: 'HASH' },
          { AttributeName: 'sk', KeyType: 'RANGE' },
        ],
        GlobalSecondaryIndexes: [
          {
            IndexName: 'topic-index',
            KeySchema: [
              { AttributeName: 'topic', KeyType: 'HASH' },
              { AttributeName: 'gsi_sk', KeyType: 'RANGE' },
            ],
            Projection: { ProjectionType: 'ALL' },
          },
        ],
      }),
    );
    await client.send(
      new UpdateTimeToLiveCommand({
        TableName: table,
        TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
      }),
    );
  });
  afterAll(async () => {
    await client.send(new DeleteTableCommand({ TableName: table }));
  });

  const sub = (c: string, s: string, topic: 'STOCK_UPDATED' | 'ORDER_PLACED', isAdmin = false) => ({
    connectionId: c,
    subscriptionId: s,
    topic,
    query: `subscription { x }`,
    variables: { a: 1 },
    operationName: 'Op',
    isAdmin,
  });

  it('stores connections and finds subscribers by topic through the GSI', async () => {
    await store.putConnection({ connectionId: 'c1', acked: true, isAdmin: true });
    expect(await store.getConnection('c1')).toEqual({
      connectionId: 'c1',
      acked: true,
      isAdmin: true,
    });
    expect(await store.getConnection('nope')).toBeNull();

    await store.addSubscription(sub('c1', 's1', 'STOCK_UPDATED', true));
    await store.addSubscription(sub('c1', 's2', 'ORDER_PLACED', true));
    await store.addSubscription(sub('c2', 's1', 'STOCK_UPDATED'));

    const stock = await store.listByTopic('STOCK_UPDATED');
    expect(stock.map((s) => `${s.connectionId}/${s.subscriptionId}`).sort()).toEqual([
      'c1/s1',
      'c2/s1',
    ]);
    expect(stock.find((s) => s.connectionId === 'c1')).toMatchObject({
      isAdmin: true,
      variables: { a: 1 },
      operationName: 'Op',
    });
    expect(await store.countSubscriptions('c1')).toBe(2);
    expect(await store.hasSubscription('c1', 's2')).toBe(true);
  });

  it('removes one subscription, then a whole connection with its subscriptions', async () => {
    await store.removeSubscription('c1', 's2');
    expect(await store.listByTopic('ORDER_PLACED')).toHaveLength(0);
    await store.removeConnection('c1');
    expect(await store.getConnection('c1')).toBeNull();
    expect((await store.listByTopic('STOCK_UPDATED')).map((s) => s.connectionId)).toEqual(['c2']);
  });

  it('pages through more than one page of subscribers and bulk-deletes a big connection', async () => {
    for (let i = 0; i < 60; i++) await store.addSubscription(sub('big', `s${i}`, 'ORDER_PLACED'));
    expect((await store.listByTopic('ORDER_PLACED')).length).toBe(60);
    await store.removeConnection('big'); // 60 rows means three BatchWrite calls of up to 25
    expect(await store.listByTopic('ORDER_PLACED')).toHaveLength(0);
  });
});
