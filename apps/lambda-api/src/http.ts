import { ApolloServer } from '@apollo/server';
import { handlers, startServerAndCreateLambdaHandler } from '@as-integrations/aws-lambda';
import { createApolloServer, createContext, log, type Ctx } from '@orbit/core';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { getRuntime, type Runtime } from './runtime';

const header = (e: APIGatewayProxyEventV2, name: string) => e.headers?.[name.toLowerCase()];

type LambdaHandler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<APIGatewayProxyStructuredResultV2>;

/** Builds the GraphQL handler. The runtime is a parameter so tests can pass a fake one. */
export function createGraphqlHandler(load: () => Promise<Runtime> = getRuntime): LambdaHandler {
  let ready: Promise<LambdaHandler> | undefined;

  const init = async (): Promise<LambdaHandler> => {
    const rt = await load();
    const server: ApolloServer<Ctx> = createApolloServer({
      schema: rt.schema,
      isProduction: rt.isProduction,
    });
    const handler = startServerAndCreateLambdaHandler(
      server,
      handlers.createAPIGatewayProxyEventV2RequestHandler(),
      {
        context: async ({ event }) =>
          createContext(rt.deps, {
            // The admin token arrives as a header on HTTP. API Gateway lower-cases header names.
            adminToken: header(event, 'x-admin-token'),
            requestId: header(event, 'x-request-id') ?? event.requestContext.requestId,
          }),
      },
    );
    return (event, context) =>
      handler(event, context, () => undefined) as Promise<APIGatewayProxyStructuredResultV2>;
  };

  return async (event, context) => {
    try {
      ready ??= init().catch((e) => {
        ready = undefined; // retry on the next invocation instead of failing forever
        throw e;
      });
      return await (
        await ready
      )(event, context);
    } catch (err) {
      // Startup failure (bad config, secret unreachable). Say nothing useful to the caller.
      log.error('lambda_start_failed', { error: err instanceof Error ? err.message : String(err) });
      return {
        statusCode: 500,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ errors: [{ message: 'Internal server error' }] }),
      };
    }
  };
}

/** Cheap liveness check for the pipeline smoke test. It does not touch the database. */
export const healthHandler = async (): Promise<APIGatewayProxyStructuredResultV2> => ({
  statusCode: 200,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify({
    status: 'ok',
    runtime: 'lambda',
    version: process.env.APP_VERSION ?? 'dev',
  }),
});

export const graphqlHandler = createGraphqlHandler();
