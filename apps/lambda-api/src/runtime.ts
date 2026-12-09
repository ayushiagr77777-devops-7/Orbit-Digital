import {
  ApiGatewayPubSub,
  RemoteReportsClient,
  armorProtection,
  buildSchema,
  createContext,
  createDb,
  loadConfig,
  logNotifier,
  parseModules,
  type AppDeps,
  type ConnectionSender,
  type SubscriptionStore,
  type WsHandlerDeps,
} from '@orbit/core';
import { ApiGatewaySender, DynamoSubscriptionStore, createSnsNotifier } from '@orbit/core/aws';
import type { GraphQLSchema } from 'graphql';

/** Everything that is expensive to build. Created once per container, outside the handler. */
export interface Runtime {
  deps: AppDeps;
  schema: GraphQLSchema;
  isProduction: boolean;
  ws: WsHandlerDeps;
  store: SubscriptionStore;
  sender: ConnectionSender;
}

const need = (name: string, v: string | undefined): string => {
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
};

export async function createRuntime(wsEndpoint?: string): Promise<Runtime> {
  const config = await loadConfig();
  const { env } = config;

  const db = createDb({
    connectionString: config.databaseUrl,
    // Each Lambda container holds at most a few connections. RDS Proxy shares the rest.
    max: env.DB_POOL_MAX,
    ssl: env.DB_SSL,
  });

  const schema = buildSchema({ modules: parseModules(config.modules) });
  const store = new DynamoSubscriptionStore({
    tableName: need('WS_TABLE_NAME', env.WS_TABLE_NAME),
    region: env.AWS_REGION,
  });
  const sender = new ApiGatewaySender({
    endpoint: need('WS_MANAGEMENT_ENDPOINT', wsEndpoint ?? env.WS_MANAGEMENT_ENDPOINT),
    region: env.AWS_REGION,
  });

  // The PubSub needs a context factory, and the context needs the PubSub. A lazy
  // factory breaks the loop: it is only called when an event is published.
  const deps: AppDeps = {
    config,
    db,
    pubsub: undefined as never,
    reports: new RemoteReportsClient({
      url: need('REPORTS_URL', env.REPORTS_URL),
      adminToken: config.adminToken,
    }),
    notifier: env.LOW_STOCK_TOPIC_ARN
      ? createSnsNotifier({ topicArn: env.LOW_STOCK_TOPIC_ARN, region: env.AWS_REGION })
      : logNotifier,
    now: () => new Date(),
  };
  deps.pubsub = new ApiGatewayPubSub({
    schema,
    store,
    sender,
    makeCtx: (isAdmin) => createContext(deps, { isAdmin }),
  });

  return {
    deps,
    schema,
    isProduction: config.isProduction,
    store,
    sender,
    ws: {
      schema,
      store,
      sender,
      adminToken: config.adminToken,
      validationRules: armorProtection(config.isProduction).validationRules,
    },
  };
}

let cached: Promise<Runtime> | undefined;
/** Warm invocations reuse the same runtime. A failed start is not cached, so the next call retries. */
export function getRuntime(wsEndpoint?: string): Promise<Runtime> {
  cached ??= createRuntime(wsEndpoint).catch((e) => {
    cached = undefined;
    throw e;
  });
  return cached;
}
