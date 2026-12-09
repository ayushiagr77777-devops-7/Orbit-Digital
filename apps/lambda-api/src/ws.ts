import {
  connectResponseHeaders,
  handleConnect,
  handleDisconnect,
  handleMessage,
  log,
} from '@orbit/core';
import type {
  APIGatewayProxyResultV2,
  APIGatewayProxyWebsocketEventV2,
  APIGatewayProxyWebsocketHandlerV2,
} from 'aws-lambda';
import { getRuntime, type Runtime } from './runtime';

type Load = (event: {
  requestContext: { domainName?: string; stage?: string };
}) => Promise<Runtime>;

/**
 * The WebSocket functions learn their own Management API address from the event, so they
 * need no reference to the API in their settings (that would be a circular dependency
 * in CloudFormation: the API needs the function and the function would need the API).
 */
const defaultLoad: Load = ({ requestContext: rc }) =>
  getRuntime(rc.domainName && rc.stage ? `https://${rc.domainName}/${rc.stage}` : undefined);

const ok: APIGatewayProxyResultV2 = { statusCode: 200 };
const fail: APIGatewayProxyResultV2 = { statusCode: 500, body: 'error' };

/** $connect: accept, and answer with the graphql-transport-ws sub-protocol header. */
export const createConnectHandler =
  (load: Load = defaultLoad): APIGatewayProxyWebsocketHandlerV2 =>
  async (event) => {
    try {
      const rt = await load(event);
      await handleConnect(rt.store, event.requestContext.connectionId);
      return { statusCode: 200, headers: connectResponseHeaders };
    } catch (err) {
      log.error('ws_connect_failed', { error: (err as Error).message });
      return fail;
    }
  };

export const createDisconnectHandler =
  (load: Load = defaultLoad): APIGatewayProxyWebsocketHandlerV2 =>
  async (event) => {
    try {
      await handleDisconnect((await load(event)).store, event.requestContext.connectionId);
      return ok;
    } catch (err) {
      log.error('ws_disconnect_failed', { error: (err as Error).message });
      return fail;
    }
  };

/** $default: every message after the connection is open (init, subscribe, ping, complete). */
export const createMessageHandler =
  (load: Load = defaultLoad) =>
  async (event: APIGatewayProxyWebsocketEventV2): Promise<APIGatewayProxyResultV2> => {
    try {
      const rt = await load(event);
      await handleMessage(rt.ws, event.requestContext.connectionId, event.body ?? '');
      return ok;
    } catch (err) {
      log.error('ws_message_failed', { error: (err as Error).message });
      return fail;
    }
  };

export const connectHandler = createConnectHandler();
export const disconnectHandler = createDisconnectHandler();
export const messageHandler = createMessageHandler();
