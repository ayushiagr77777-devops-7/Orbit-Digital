import {
  execute,
  parse,
  type DocumentNode,
  type ExecutionResult,
  type GraphQLSchema,
} from 'graphql';
import type { Ctx } from '../context/context';
import type { StoredSubscription } from './store';

// Parsing is the expensive part and many browsers send the same query text.
const parsed = new Map<string, DocumentNode>();
function parseCached(query: string): DocumentNode {
  let doc = parsed.get(query);
  if (!doc) {
    if (parsed.size > 200) parsed.clear(); // simple bound, queries are few and small
    doc = parse(query);
    parsed.set(query, doc);
  }
  return doc;
}

/**
 * Runs one stored subscription's selection set against a published payload.
 * This mirrors what graphql-js does for each event of a native subscription:
 * the payload becomes the root value and the field's `resolve` function returns it,
 * then the browser's own selection set (the fields it asked for) is resolved on top.
 */
export function executeSubscriptionEvent(
  schema: GraphQLSchema,
  sub: Pick<StoredSubscription, 'query' | 'variables' | 'operationName'>,
  payload: unknown,
  ctx: Ctx,
): Promise<ExecutionResult> | ExecutionResult {
  return execute({
    schema,
    document: parseCached(sub.query),
    rootValue: payload,
    contextValue: ctx,
    variableValues: sub.variables ?? undefined,
    operationName: sub.operationName ?? undefined,
  }) as Promise<ExecutionResult> | ExecutionResult;
}
