import { ApolloServer, type ApolloServerPlugin } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloArmor } from '@escape.tech/graphql-armor';
import type { GraphQLFormattedError, GraphQLSchema } from 'graphql';
import type { Ctx } from '../context/context';
import { SAFE_CODES } from '../errors';
import { operationMetricsPlugin } from '../observability/plugins';

export interface ServerOptions {
  schema: GraphQLSchema;
  isProduction: boolean;
  extraPlugins?: ApolloServerPlugin<Ctx>[];
}

/**
 * The single place where Apollo Server is configured, shared by Lambda and Fargate.
 * Hardening (section 8 of the spec):
 *  - depth, cost, token and alias limits (GraphQL Armor) against expensive queries
 *  - introspection and the landing page off in production
 *  - masked errors in production: no stack traces, no SQL text
 *  - per-operation logs and metrics
 */
/** The query limits, shared by HTTP and by WebSocket subscribe messages so both are equally protected. */
export function armorProtection(isProduction: boolean) {
  return new ApolloArmor({
    maxDepth: { n: 8 },
    costLimit: { maxCost: 3000 },
    maxTokens: { n: 1500 },
    maxAliases: { n: 15 },
    maxDirectives: { n: 10 },
    blockFieldSuggestion: { enabled: isProduction },
  }).protect();
}

export function createApolloServer(opts: ServerOptions): ApolloServer<Ctx> {
  const protection = armorProtection(opts.isProduction);

  return new ApolloServer<Ctx>({
    schema: opts.schema,
    introspection: !opts.isProduction,
    includeStacktraceInErrorResponses: false,
    allowBatchedHttpRequests: false,
    validationRules: protection.validationRules,
    plugins: [
      ...(protection.plugins as ApolloServerPlugin<Ctx>[]),
      operationMetricsPlugin(),
      ...(opts.isProduction ? [ApolloServerPluginLandingPageDisabled()] : []),
      ...(opts.extraPlugins ?? []),
    ],
    formatError: (formatted, _error): GraphQLFormattedError => {
      const code = String(formatted.extensions?.code ?? 'INTERNAL_SERVER_ERROR');
      if (!opts.isProduction || SAFE_CODES.has(code)) {
        // Never forward stack traces, even in development responses.
        const { stacktrace: _s, ...ext } = (formatted.extensions ?? {}) as Record<string, unknown>;
        return { ...formatted, extensions: ext };
      }
      return { message: 'Internal server error', extensions: { code: 'INTERNAL_SERVER_ERROR' } };
    },
  });
}
