import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { getMainDefinition } from '@apollo/client/utilities';
import { createClient } from 'graphql-ws';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';
const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) ??
  API_URL.replace(/^http/, 'ws') + '/graphql';

export type ConnectionState = 'connecting' | 'connected' | 'disconnected';

/** A tiny store so the header's "Live" dot can follow the WebSocket without prop drilling. */
export interface ConnectionStore {
  subscribe(cb: () => void): () => void;
  getSnapshot(): ConnectionState;
}

export interface Api {
  client: ApolloClient;
  connection: ConnectionStore;
  dispose(): void;
}

/**
 * One Apollo client per audience. The shop client has no token. The admin client is
 * created after the admin enters the token and keeps it in memory only: it is sent as the
 * x-admin-token header on HTTP and in the connection_init message on the WebSocket
 * (browsers cannot set headers on a WebSocket).
 */
export function createApi(opts: { adminToken?: string } = {}): Api {
  let state: ConnectionState = 'connecting';
  const listeners = new Set<() => void>();
  let wasDisconnected = false;
  const set = (s: ConnectionState) => {
    if (state === s) return;
    state = s;
    listeners.forEach((l) => l());
  };

  const wsClient = createClient({
    url: WS_URL,
    lazy: true,
    // Reconnect forever with backoff: a shopper on a flaky mobile network must recover alone.
    retryAttempts: Infinity,
    shouldRetry: () => true,
    connectionParams: () => (opts.adminToken ? { adminToken: opts.adminToken } : {}),
    on: {
      connecting: () => set('connecting'),
      connected: () => {
        set('connected');
        // Events missed while offline are gone, so refetch what is on screen after a reconnect.
        if (wasDisconnected) void client.refetchQueries({ include: 'active' });
        wasDisconnected = false;
      },
      closed: () => {
        wasDisconnected = true;
        set('disconnected');
      },
    },
  });

  const http = new HttpLink({
    uri: `${API_URL}/graphql`,
    headers: opts.adminToken ? { 'x-admin-token': opts.adminToken } : {},
  });
  const link = ApolloLink.split(
    ({ query }) => {
      const def = getMainDefinition(query);
      return def.kind === 'OperationDefinition' && def.operation === 'subscription';
    },
    new GraphQLWsLink(wsClient),
    http,
  );

  const client = new ApolloClient({ link, cache: new InMemoryCache() });
  return {
    client,
    connection: {
      subscribe: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      getSnapshot: () => state,
    },
    dispose: () => void wsClient.dispose(),
  };
}
