import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RemoteReportsClient, buildSchema, createApolloServer, createContext } from '../../src';
import { checkout } from '../../src/services/checkout';
import {
  createTestEnv,
  key,
  productBySku,
  TEST_ADMIN_TOKEN,
  type TestEnv,
} from '../helpers/testDb';

let env: TestEnv;
beforeAll(async () => (env = await createTestEnv()));
afterAll(async () => env.cleanup());

/**
 * A fake "network" that talks to a REAL reports-only schema (what Fargate runs in AWS).
 * It records the headers the Lambda side sent, so we can check the token is forwarded.
 */
function fakeFargate(opts: { failTimes?: number; status?: number } = {}) {
  const calls: { headers: Record<string, string>; body: { operationName: string } }[] = [];
  let failures = opts.failTimes ?? 0;
  const server = createApolloServer({
    schema: buildSchema({ modules: ['reports'] }),
    isProduction: false,
  });
  const ready = server.start();
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    await ready;
    const headers = init.headers as Record<string, string>;
    const body = JSON.parse(String(init.body));
    calls.push({ headers, body });
    if (failures-- > 0) throw new TypeError('connect ECONNREFUSED');
    if (opts.status)
      return new Response('{"errors":[{"message":"boom"}]}', { status: opts.status });
    const r = await server.executeOperation(body, {
      contextValue: createContext(env.deps, { adminToken: headers['x-admin-token'] }),
    });
    if (r.body.kind !== 'single') throw new Error('unexpected');
    return new Response(JSON.stringify(r.body.singleResult), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe('RemoteReportsClient (Lambda calling the Fargate reports service)', () => {
  it('returns the same numbers as the local client and forwards the admin token', async () => {
    const p = await productBySku(env.db, 'AUD-PBPRO');
    await checkout(env.ctx(), {
      email: 'remote@example.com',
      idempotencyKey: key(),
      lines: [{ productId: p.id, quantity: 2 }],
    });
    const net = fakeFargate();
    const remote = new RemoteReportsClient({
      url: 'http://reports.internal/graphql',
      adminToken: TEST_ADMIN_TOKEN,
      fetchImpl: net.fetchImpl,
    });

    expect(await remote.saleSummary()).toEqual(await env.deps.reports.saleSummary());
    const [remoteReports, localReports] = [
      await remote.productReports(),
      await env.deps.reports.productReports(),
    ];
    expect(remoteReports).toEqual(localReports);
    const hourly = await remote.hourlySales();
    expect(hourly[0]!.hour).toBeInstanceOf(Date);
    expect(hourly).toEqual(await env.deps.reports.hourlySales());
    expect(net.calls.every((c) => c.headers['x-admin-token'] === TEST_ADMIN_TOKEN)).toBe(true);
  });

  it('the Lambda schema serves reports through the remote client end to end', async () => {
    const net = fakeFargate();
    const remote = new RemoteReportsClient({
      url: 'x',
      adminToken: TEST_ADMIN_TOKEN,
      fetchImpl: net.fetchImpl,
    });
    const server = createApolloServer({
      schema: buildSchema({ modules: ['catalog', 'reports'] }),
      isProduction: false,
    });
    await server.start();
    const res = await server.executeOperation(
      {
        query:
          '{ saleSummary { oversoldUnits totalOrders } productReports { unitsSold product { name } } }',
      },
      {
        contextValue: createContext(
          { ...env.deps, reports: remote },
          { adminToken: TEST_ADMIN_TOKEN },
        ),
      },
    );
    if (res.body.kind !== 'single') throw new Error('unexpected');
    expect(res.body.singleResult.errors).toBeUndefined();
    expect(
      (res.body.singleResult.data!.saleSummary as { oversoldUnits: number }).oversoldUnits,
    ).toBe(0);
    await server.stop();
  });

  it('retries once on a network error, then succeeds', async () => {
    const net = fakeFargate({ failTimes: 1 });
    const remote = new RemoteReportsClient({
      url: 'x',
      adminToken: TEST_ADMIN_TOKEN,
      fetchImpl: net.fetchImpl,
    });
    await expect(remote.saleSummary()).resolves.toBeDefined();
    expect(net.calls).toHaveLength(2);
  });

  it('gives clients a safe REPORTS_UNAVAILABLE error when the service is down or errors', async () => {
    for (const net of [fakeFargate({ failTimes: 5 }), fakeFargate({ status: 500 })]) {
      const remote = new RemoteReportsClient({
        url: 'x',
        adminToken: TEST_ADMIN_TOKEN,
        fetchImpl: net.fetchImpl,
      });
      await expect(remote.saleSummary()).rejects.toMatchObject({
        message: 'Reports are temporarily unavailable',
        extensions: { code: 'REPORTS_UNAVAILABLE' },
      });
    }
  });

  it('does not retry a real answer from the service (wrong token is not a network blip)', async () => {
    const net = fakeFargate();
    const remote = new RemoteReportsClient({
      url: 'x',
      adminToken: 'wrong-token',
      fetchImpl: net.fetchImpl,
    });
    await expect(remote.saleSummary()).rejects.toMatchObject({
      extensions: { code: 'REPORTS_UNAVAILABLE' },
    });
    expect(net.calls).toHaveLength(1);
  });
});
