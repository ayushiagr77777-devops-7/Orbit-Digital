// Secrets are read at runtime and cached outside the handler, so a warm Lambda
// container or a long-running Fargate task calls Secrets Manager only once.
const cache = new Map<string, Promise<string>>();

export function getSecretString(arn: string, region?: string): Promise<string> {
  let hit = cache.get(arn);
  if (!hit) {
    hit = (async () => {
      // Imported lazily so local development never loads the AWS SDK at all.
      const { SecretsManagerClient, GetSecretValueCommand } =
        await import('@aws-sdk/client-secrets-manager');
      const client = new SecretsManagerClient({ region });
      const out = await client.send(new GetSecretValueCommand({ SecretId: arn }));
      if (!out.SecretString) throw new Error('Secret has no string value');
      return out.SecretString;
    })();
    // Do not cache failures, or one bad call would break the container for good.
    hit.catch(() => cache.delete(arn));
    cache.set(arn, hit);
  }
  return hit;
}
