import type { ApolloServerPlugin } from '@apollo/server';
import { randomUUID } from 'node:crypto';
import { log } from './logger';
import { emitMetric } from './metrics';
import type { Ctx } from '../context/context';

/**
 * Every request is POST /graphql, so URL-level metrics are useless. This plugin
 * logs and measures each request by GraphQL operation name instead.
 */
export function operationMetricsPlugin(): ApolloServerPlugin<Ctx> {
  return {
    async requestDidStart() {
      const started = process.hrtime.bigint();
      let failed = false;
      const errorCodes: string[] = [];
      return {
        async didEncounterErrors({ errors, contextValue }) {
          failed = true;
          for (const e of errors) {
            const code = String(e.extensions?.code ?? 'INTERNAL_SERVER_ERROR');
            errorCodes.push(code);
            // Full detail goes to the log only. Clients get a masked message in production.
            log.error('graphql_error', {
              requestId: contextValue?.requestId,
              code,
              message: e.message,
              path: e.path,
              stack: e.originalError?.stack,
            });
          }
        },
        async willSendResponse({ request, contextValue }) {
          const operation = request.operationName ?? 'anonymous';
          const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
          log.info('graphql_request', {
            requestId: contextValue?.requestId ?? randomUUID(),
            operation,
            durationMs: Math.round(durationMs * 10) / 10,
            outcome: failed ? 'error' : 'ok',
            errorCodes: errorCodes.length ? errorCodes : undefined,
            admin: contextValue?.isAdmin || undefined,
          });
          emitMetric('OperationDuration', durationMs, 'Milliseconds', { Operation: operation });
          emitMetric('OperationErrors', failed ? 1 : 0, 'Count', { Operation: operation });
        },
      };
    },
  };
}
