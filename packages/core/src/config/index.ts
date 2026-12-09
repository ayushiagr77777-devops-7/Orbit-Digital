import { readEnv, type Env } from './env';
import { getSecretString } from './secrets';

export interface AppConfig {
  env: Env;
  isProduction: boolean;
  databaseUrl: string;
  adminToken: string;
  modules: string[];
}

let cached: Promise<AppConfig> | undefined;

/** Loads configuration once per process. Secrets come from env locally and Secrets Manager in AWS. */
export function loadConfig(): Promise<AppConfig> {
  cached ??= build().catch((e) => {
    cached = undefined;
    throw e;
  });
  return cached;
}

async function build(): Promise<AppConfig> {
  const env = readEnv();

  let databaseUrl = env.DATABASE_URL;
  if (!databaseUrl && env.DB_HOST && env.DB_USER && env.DB_PASSWORD) {
    // Fargate: the credentials were injected by ECS, so no Secrets Manager call is needed.
    databaseUrl =
      `postgres://${encodeURIComponent(env.DB_USER)}:${encodeURIComponent(env.DB_PASSWORD)}` +
      `@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`;
  }
  if (!databaseUrl) {
    if (!env.DB_HOST || !env.DB_SECRET_ARN) {
      throw new Error(
        'Set DATABASE_URL, or DB_HOST with DB_USER and DB_PASSWORD, or DB_HOST with DB_SECRET_ARN',
      );
    }
    // RDS-managed secrets are JSON: {"username": "...", "password": "..."}
    const creds = JSON.parse(await getSecretString(env.DB_SECRET_ARN, env.AWS_REGION)) as {
      username: string;
      password: string;
    };
    databaseUrl =
      `postgres://${encodeURIComponent(creds.username)}:${encodeURIComponent(creds.password)}` +
      `@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`;
  }

  let adminToken = env.ADMIN_TOKEN;
  if (!adminToken && env.ADMIN_TOKEN_SECRET_ARN) {
    adminToken = (await getSecretString(env.ADMIN_TOKEN_SECRET_ARN, env.AWS_REGION)).trim();
  }
  // An empty token must never match: with no token configured, every admin call is refused.
  return {
    env,
    isProduction: env.NODE_ENV === 'production',
    databaseUrl,
    adminToken: adminToken ?? '',
    modules: env.MODULES.split(',')
      .map((m) => m.trim())
      .filter(Boolean),
  };
}

export { readEnv, type Env };
