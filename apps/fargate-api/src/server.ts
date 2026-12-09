import { HeaderMap } from '@apollo/server';
import {
  buildSchema,
  createApolloServer,
  createContext,
  createLocalDeps,
  log,
  parseModules,
  type Ctx,
} from '@orbit/core';
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { useServer } from 'graphql-ws/use/ws';
import { WebSocketServer } from 'ws';

const MAX_BODY_BYTES = 100_000;

async function main() {
  const deps = await createLocalDeps();
  const { config } = deps;
  const modules = parseModules(config.modules);
  const schema = buildSchema({ modules });

  const apollo = createApolloServer({ schema, isProduction: config.isProduction });
  await apollo.start();

  const allowedOrigins = config.env.CORS_ORIGINS.split(',').map((s) => s.trim());
  const cors = (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigins.includes('*') ? '*' : origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'content-type,x-admin-token,x-request-id');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    }
  };

  const http = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    cors(req, res);
    try {
      // The ALB health check. Cheap on purpose: it must not touch the database,
      // otherwise a database blip would make the load balancer kill every task.
      if (url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}');
        return;
      }
      if (url.pathname !== '/graphql') {
        res.writeHead(404).end();
        return;
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end();
        return;
      }

      const body = await readBody(req);
      const headers = new HeaderMap();
      for (const [k, v] of Object.entries(req.headers))
        if (v !== undefined) headers.set(k, String(v));

      const result = await apollo.executeHTTPGraphQLRequest({
        httpGraphQLRequest: {
          method: (req.method ?? 'GET').toUpperCase(),
          headers,
          search: url.search,
          body,
        },
        context: async () =>
          createContext(deps, {
            adminToken: headerValue(req.headers['x-admin-token']),
            requestId: headerValue(req.headers['x-request-id']) ?? randomUUID(),
          }),
      });

      for (const [k, v] of result.headers) res.setHeader(k, v);
      res.statusCode = result.status ?? 200;
      // GraphQL Armor reports a rejected query (token limit) in a way Apollo answers
      // with 500. That is the client's fault, not ours: return 400 so load balancer
      // and CloudWatch 5xx alarms only count real server faults.
      if (
        res.statusCode === 500 &&
        result.body.kind === 'complete' &&
        isClientError(result.body.string)
      ) {
        res.statusCode = 400;
      }
      if (result.body.kind === 'complete') {
        res.end(result.body.string);
      } else {
        for await (const chunk of result.body.asyncIterator) res.write(chunk);
        res.end();
      }
    } catch (err) {
      const tooBig = err instanceof Error && err.message === 'BODY_TOO_LARGE';
      if (!tooBig)
        log.error('http_error', { error: err instanceof Error ? err.message : String(err) });
      if (!res.headersSent)
        res.writeHead(tooBig ? 413 : 500, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          errors: [{ message: tooBig ? 'Request too large' : 'Internal server error' }],
        }),
      );
    }
  });

  // Native subscriptions over graphql-ws. Only wired up when this process serves
  // subscription modules (MODULES=all locally). The reports-only service has none.
  if (schema.getSubscriptionType()) {
    const wss = new WebSocketServer({ server: http, path: '/graphql' });
    useServer(
      {
        schema,
        // Browsers cannot set headers on a WebSocket, so the admin token travels
        // in the connection_init payload instead of x-admin-token.
        context: (ctx): Ctx =>
          createContext(deps, {
            adminToken: (ctx.connectionParams as { adminToken?: string } | undefined)?.adminToken,
          }),
      },
      wss,
    );
  }

  http.listen(config.env.PORT, () =>
    log.info('server_started', {
      port: config.env.PORT,
      modules,
      subscriptions: !!schema.getSubscriptionType(),
    }),
  );

  // ECS sends SIGTERM when it replaces a task. Finish in-flight requests, then exit.
  const shutdown = () => {
    log.info('shutting_down');
    http.close(() => void deps.db.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

function isClientError(body: string): boolean {
  try {
    const errors =
      (JSON.parse(body) as { errors?: { extensions?: { code?: string } }[] }).errors ?? [];
    return (
      errors.length > 0 && errors.every((e) => e.extensions?.code === 'GRAPHQL_VALIDATION_FAILED')
    );
  } catch {
    return false;
  }
}

function headerValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function readBody(req: IncomingMessage): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'OPTIONS') return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve(undefined);
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(undefined); // Apollo answers with a clean 400 for a missing body
      }
    });
    req.on('error', reject);
  });
}

main().catch((err) => {
  log.error('startup_failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
