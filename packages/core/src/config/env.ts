import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Local: a full connection string. AWS: host + secret ARN (password comes from Secrets Manager).
  DATABASE_URL: z.string().optional(),
  DB_HOST: z.string().optional(),
  DB_PORT: z.coerce.number().default(5432),
  DB_NAME: z.string().default('orbit'),
  DB_SECRET_ARN: z.string().optional(),
  // Fargate: ECS injects these from the RDS secret through the task definition "secrets" block.
  DB_USER: z.string().optional(),
  DB_PASSWORD: z.string().optional(),
  DB_SSL: z.enum(['disable', 'require']).default('disable'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  // Local: the token itself. AWS: the secret ARN, the value is fetched at runtime.
  ADMIN_TOKEN: z.string().optional(),
  ADMIN_TOKEN_SECRET_ARN: z.string().optional(),
  MODULES: z.string().default('all'),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGINS: z.string().default('*'),
  AWS_REGION: z.string().optional(),
  // Lambda only: where the Fargate reports service lives (internal ALB) and the realtime plumbing.
  REPORTS_URL: z.string().optional(),
  LOW_STOCK_TOPIC_ARN: z.string().optional(),
  WS_TABLE_NAME: z.string().optional(),
  WS_MANAGEMENT_ENDPOINT: z.string().optional(),
  METRICS_MODE: z.enum(['off', 'emf']).default('off'),
});

export type Env = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    // List the bad variable names only, never their values.
    const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${names}`);
  }
  return parsed.data;
}
