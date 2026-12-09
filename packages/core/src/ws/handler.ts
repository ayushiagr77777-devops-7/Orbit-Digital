import {
  GraphQLError,
  Kind,
  getOperationAST,
  parse,
  specifiedRules,
  validate,
  type GraphQLSchema,
  type ValidationRule,
} from 'graphql';
import { isValidAdminToken } from '../context/admin';
import { log } from '../observability/logger';
import { parseClientMessage, type ServerMessage } from './protocol';
import type { ConnectionSender, StoredSubscription, SubscriptionStore } from './store';
import { ADMIN_ONLY_FIELDS, TOPIC_BY_FIELD } from './topics';

export interface WsHandlerDeps {
  schema: GraphQLSchema;
  store: SubscriptionStore;
  sender: ConnectionSender;
  adminToken: string;
  /** GraphQL Armor rules, so subscribe messages get the same limits as HTTP requests. */
  validationRules?: ValidationRule[];
  maxSubscriptionsPerConnection?: number;
}

const send = (d: WsHandlerDeps, connectionId: string, m: ServerMessage) =>
  d.sender.send(connectionId, JSON.stringify(m));

/** API Gateway $connect route. */
export async function handleConnect(store: SubscriptionStore, connectionId: string) {
  await store.putConnection({ connectionId, acked: false, isAdmin: false });
}

/** API Gateway $disconnect route. */
export async function handleDisconnect(store: SubscriptionStore, connectionId: string) {
  await store.removeConnection(connectionId);
}

/** API Gateway $default route: every message after the connection is open. */
export async function handleMessage(d: WsHandlerDeps, connectionId: string, raw: string) {
  const msg = parseClientMessage(raw);
  if (!msg) return d.sender.close(connectionId); // protocol says: close with 4400

  switch (msg.type) {
    case 'connection_init': {
      const existing = await d.store.getConnection(connectionId);
      if (existing?.acked) return d.sender.close(connectionId); // a second init is a protocol error
      // Browsers cannot set headers on a WebSocket, so the admin token travels here
      // in the connection_init payload (never in the URL, which would reach access logs).
      const token =
        typeof msg.payload?.adminToken === 'string' ? msg.payload.adminToken : undefined;
      await d.store.putConnection({
        connectionId,
        acked: true,
        isAdmin: isValidAdminToken(token, d.adminToken),
      });
      await send(d, connectionId, { type: 'connection_ack' });
      return;
    }
    case 'ping':
      await send(d, connectionId, { type: 'pong' });
      return;
    case 'pong':
      return;
    case 'complete':
      await d.store.removeSubscription(connectionId, msg.id);
      return;
    case 'subscribe':
      return subscribe(d, connectionId, msg.id, msg.payload);
  }
}

async function subscribe(
  d: WsHandlerDeps,
  connectionId: string,
  id: string,
  p: { query: string; variables?: Record<string, unknown> | null; operationName?: string | null },
) {
  const conn = await d.store.getConnection(connectionId);
  if (!conn?.acked) return d.sender.close(connectionId); // subscribe before connection_init

  const fail = (errors: { message: string }[]) =>
    send(d, connectionId, { type: 'error', id, payload: errors });

  let doc;
  try {
    doc = parse(p.query);
  } catch (e) {
    return fail([{ message: e instanceof GraphQLError ? e.message : 'Invalid query' }]);
  }
  const problems = validate(d.schema, doc, [...specifiedRules, ...(d.validationRules ?? [])]);
  if (problems.length > 0) return fail(problems.map((e) => ({ message: e.message })));

  const op = getOperationAST(doc, p.operationName ?? undefined);
  const root = op?.selectionSet.selections;
  if (
    !op ||
    op.operation !== 'subscription' ||
    !root ||
    root.length !== 1 ||
    root[0]!.kind !== Kind.FIELD
  ) {
    return fail([{ message: 'Send exactly one subscription operation with a single root field' }]);
  }
  const field = root[0]!.name.value;
  const topic = TOPIC_BY_FIELD[field];
  if (!topic) return fail([{ message: `Unknown subscription "${field}"` }]);

  // Same behaviour as the native server: a refused subscription is one error message, then complete.
  if (ADMIN_ONLY_FIELDS.has(field) && !conn.isAdmin) {
    await send(d, connectionId, {
      type: 'next',
      id,
      payload: {
        errors: [
          { message: 'Admin access required', path: [field], extensions: { code: 'FORBIDDEN' } },
        ],
      },
    });
    await send(d, connectionId, { type: 'complete', id });
    return;
  }

  if (await d.store.hasSubscription(connectionId, id)) return d.sender.close(connectionId); // duplicate id
  const max = d.maxSubscriptionsPerConnection ?? 10;
  if ((await d.store.countSubscriptions(connectionId)) >= max) {
    log.warn('ws_too_many_subscriptions', { connectionId });
    return d.sender.close(connectionId);
  }

  const sub: StoredSubscription = {
    connectionId,
    subscriptionId: id,
    topic,
    query: p.query,
    variables: p.variables ?? null,
    operationName: p.operationName ?? null,
    isAdmin: conn.isAdmin,
  };
  await d.store.addSubscription(sub);
}
