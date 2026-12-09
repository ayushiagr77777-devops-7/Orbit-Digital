import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../config';
import type { Db } from '../db/pool';
import { createLoaders, type Loaders } from '../loaders';
import type { Notifier } from '../notifier';
import type { PubSub } from '../pubsub/PubSub';
import type { ReportsClient } from '../reports/ReportsClient';
import { isValidAdminToken } from './admin';

/** Long-lived dependencies, created once per process (outside the Lambda handler). */
export interface AppDeps {
  config: Pick<AppConfig, 'adminToken' | 'isProduction'>;
  db: Db;
  pubsub: PubSub;
  reports: ReportsClient;
  notifier: Notifier;
  now: () => Date;
}

/** Per-request context passed to every resolver. */
export interface Ctx extends AppDeps {
  loaders: Loaders;
  isAdmin: boolean;
  requestId: string;
}

export function createContext(
  deps: AppDeps,
  req: { adminToken?: string; isAdmin?: boolean; requestId?: string } = {},
): Ctx {
  return {
    ...deps,
    // Fresh loaders per request: DataLoader caches must never leak between users.
    loaders: createLoaders(deps.db),
    // isAdmin is passed directly by the WebSocket path, where the token was checked at connection_init.
    isAdmin: req.isAdmin ?? isValidAdminToken(req.adminToken, deps.config.adminToken),
    requestId: req.requestId ?? randomUUID(),
  };
}
