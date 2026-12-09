import {
  InMemoryPubSub,
  InMemorySubscriptionStore,
  buildSchema,
  createDb,
  logNotifier,
  LocalReportsClient,
  type ConnectionSender,
} from '@orbit/core';
import type { APIGatewayProxyEventV2, APIGatewayProxyWebsocketEventV2, Context } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { createGraphqlHandler, healthHandler } from '../src/http';
import { createConnectHandler, createDisconnectHandler, createMessageHandler } from '../src/ws';
import type { Runtime } from '../src/runtime';

const sent: string[] = [];
const sender: ConnectionSender = {
  async send(_id, data) {
    sent.push(data);
    return 'ok';
  },
  async close() {},
};

function fakeRuntime(isProduction = false): Runtime {
  // The pool connects lazily, so queries that never touch the database need no Postgres.
  const db = createDb({ connectionString: 'postgres://x:x@localhost:1/x', max: 1, ssl: 'disable' });
  const schema = buildSchema({ modules: ['catalog', 'sale', 'orders', 'inventory', 'reports'] });
  const store = new InMemorySubscriptionStore();
  return {
    isProduction,
    schema,
    store,
    sender,
    deps: {
      config: { adminToken: 'secret-token', isProduction },
      db,
      pubsub: new InMemoryPubSub(),
      reports: new LocalReportsClient(db),
      notifier: logNotifier,
      now: () => new Date(),
    },
    ws: { schema, store, sender, adminToken: 'secret-token' },
  };
}

const httpEvent = (body: unknown, headers: Record<string, string> = {}): APIGatewayProxyEventV2 =>
  ({
    version: '2.0',
    routeKey: 'POST /graphql',
    rawPath: '/graphql',
    rawQueryString: '',
    headers: { 'content-type': 'application/json', ...headers },
    requestContext: {
      http: {
        method: 'POST',
        path: '/graphql',
        sourceIp: '1.1.1.1',
        protocol: 'HTTP/1.1',
        userAgent: 't',
      },
      requestId: 'req-1',
    },
    body: JSON.stringify(body),
    isBase64Encoded: false,
  }) as unknown as APIGatewayProxyEventV2;

const wsEvent = (connectionId: string, body?: unknown) =>
  ({
    requestContext: { connectionId },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as APIGatewayProxyWebsocketEventV2;

describe('HTTP handler', () => {
  it('answers a GraphQL query', async () => {
    const h = createGraphqlHandler(async () => fakeRuntime());
    const res = await h(httpEvent({ query: '{ __typename }' }), {} as Context);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body as string).data.__typename).toBe('Query');
  });

  it('refuses admin fields without the token', async () => {
    const h = createGraphqlHandler(async () => fakeRuntime());
    const res = await h(
      httpEvent({ query: 'mutation { restockProduct(productId: "x", quantity: 1) { stock } }' }),
      {} as Context,
    );
    expect(JSON.parse(res.body as string).errors[0].extensions.code).toBe('FORBIDDEN');
  });

  it('turns a failed start into a plain 500 with no details', async () => {
    const h = createGraphqlHandler(async () => {
      throw new Error('secret db password in message');
    });
    const res = await h(httpEvent({ query: '{ __typename }' }), {} as Context);
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('password');
  });

  it('health does not need the database', async () => {
    expect((await healthHandler()).statusCode).toBe(200);
  });
});

describe('WebSocket handlers', () => {
  it('$connect answers with the graphql-transport-ws sub-protocol', async () => {
    const rt = fakeRuntime();
    const res = (await createConnectHandler(async () => rt)(
      wsEvent('c1'),
      {} as Context,
      () => undefined,
    )) as { statusCode: number; headers: Record<string, string> };
    expect(res.statusCode).toBe(200);
    expect(res.headers['Sec-WebSocket-Protocol']).toBe('graphql-transport-ws');
    expect(await rt.store.getConnection('c1')).not.toBeNull();
  });

  it('acks connection_init and marks admin only with the right token', async () => {
    const rt = fakeRuntime();
    const connect = createConnectHandler(async () => rt);
    const message = createMessageHandler(async () => rt);
    await connect(wsEvent('c1'), {} as Context, () => undefined);
    await connect(wsEvent('c2'), {} as Context, () => undefined);
    await message(
      wsEvent('c1', { type: 'connection_init', payload: { adminToken: 'secret-token' } }),
    );
    await message(wsEvent('c2', { type: 'connection_init', payload: { adminToken: 'wrong' } }));
    expect((await rt.store.getConnection('c1'))?.isAdmin).toBe(true);
    expect((await rt.store.getConnection('c2'))?.isAdmin).toBe(false);
    expect(sent.some((s) => s.includes('connection_ack'))).toBe(true);
  });

  it('$disconnect removes the connection', async () => {
    const rt = fakeRuntime();
    await createConnectHandler(async () => rt)(wsEvent('c9'), {} as Context, () => undefined);
    await createDisconnectHandler(async () => rt)(wsEvent('c9'), {} as Context, () => undefined);
    expect(await rt.store.getConnection('c9')).toBeNull();
  });

  it('returns 500 and not an exception when the store fails', async () => {
    const res = (await createMessageHandler(async () => {
      throw new Error('boom');
    })(wsEvent('c1', { type: 'ping' }))) as { statusCode: number };
    expect(res.statusCode).toBe(500);
  });
});
