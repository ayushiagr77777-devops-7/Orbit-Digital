import { z } from 'zod';

/**
 * The browser uses the standard `graphql-ws` client both locally (native server) and
 * on AWS (API Gateway + Lambda). This file is the protocol the Lambda side speaks.
 * Spec: https://github.com/enisdenjo/graphql-ws/blob/master/PROTOCOL.md
 *
 * IMPORTANT for the $connect route: API Gateway must answer with the header
 * `Sec-WebSocket-Protocol: graphql-transport-ws`, otherwise the graphql-ws client
 * closes the socket straight away. See connectResponseHeaders().
 */
export const WS_SUBPROTOCOL = 'graphql-transport-ws';
export const connectResponseHeaders = { 'Sec-WebSocket-Protocol': WS_SUBPROTOCOL };

const clientMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('connection_init'),
    payload: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({ type: z.literal('ping'), payload: z.record(z.string(), z.unknown()).optional() }),
  z.object({ type: z.literal('pong'), payload: z.record(z.string(), z.unknown()).optional() }),
  z.object({
    type: z.literal('subscribe'),
    id: z.string().min(1).max(64),
    payload: z.object({
      query: z.string().max(5000),
      variables: z.record(z.string(), z.unknown()).nullish(),
      operationName: z.string().nullish(),
    }),
  }),
  z.object({ type: z.literal('complete'), id: z.string().min(1).max(64) }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

/** Returns null for anything that is not valid JSON or not a known message. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 20_000) return null;
  try {
    const parsed = clientMessage.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type ServerMessage =
  | { type: 'connection_ack' }
  | { type: 'pong' }
  | { type: 'ping' }
  | { type: 'next'; id: string; payload: unknown }
  | { type: 'error'; id: string; payload: { message: string }[] }
  | { type: 'complete'; id: string };
