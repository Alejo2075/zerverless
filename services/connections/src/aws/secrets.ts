import { GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import type { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

/**
 * Reads a secret by name and caches the value for the lifetime of the Lambda
 * execution environment — standard cold-start-vs-warm-invocation tradeoff,
 * avoiding a GetSecretValue call on every request. The cache is keyed by
 * secret name so one module serves every secret this service reads.
 */
const cache = new Map<string, Promise<string>>();

export function getSecretValue(client: SecretsManagerClient, secretName: string): Promise<string> {
  const cached = cache.get(secretName);
  if (cached) return cached;

  const promise = client
    .send(new GetSecretValueCommand({ SecretId: secretName }))
    .then((result) => {
      if (!result.SecretString) {
        throw new Error(`Secret "${secretName}" has no string value.`);
      }
      return result.SecretString;
    });
  cache.set(secretName, promise);
  return promise;
}

/** Test-only escape hatch — production code never needs to clear the cache. */
export function clearSecretsCache(): void {
  cache.clear();
}
