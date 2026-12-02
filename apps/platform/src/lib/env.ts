export interface Env {
  apiBaseUrl: string;
  userPoolId: string;
  userPoolClientId: string;
  cognitoHostedUiDomain: string;
  awsRegion: string;
}

const ENV_KEYS: Record<keyof Env, string> = {
  apiBaseUrl: "VITE_API_BASE_URL",
  userPoolId: "VITE_USER_POOL_ID",
  userPoolClientId: "VITE_USER_POOL_CLIENT_ID",
  cognitoHostedUiDomain: "VITE_COGNITO_HOSTED_UI_DOMAIN",
  awsRegion: "VITE_AWS_REGION",
};

/** Local `pnpm dev` and tests: all values from VITE_* variables, or nothing. */
function readBuildEnv(): Env | undefined {
  const raw = import.meta.env as Record<string, string | undefined>;
  const entries = Object.entries(ENV_KEYS).map(([key, envKey]) => [key, raw[envKey]] as const);
  if (entries.some(([, value]) => !value)) return undefined;
  return Object.fromEntries(entries) as unknown as Env;
}

export function parseRuntimeConfig(value: unknown): Env {
  const record = (value ?? {}) as Record<string, unknown>;
  const missing = (Object.keys(ENV_KEYS) as (keyof Env)[]).filter(
    (key) => typeof record[key] !== "string" || !record[key],
  );
  if (missing.length > 0) {
    throw new Error(`Invalid /config.json — missing ${missing.join(", ")}.`);
  }
  return Object.fromEntries(
    (Object.keys(ENV_KEYS) as (keyof Env)[]).map((key) => [key, record[key]]),
  ) as unknown as Env;
}

/**
 * Filled synchronously from VITE_* variables when they are all set (local
 * dev, tests); otherwise by initEnv() from the deployed `/config.json`
 * before the app module loads (see main.tsx).
 */
export const env: Env = readBuildEnv() ?? ({} as Env);

export async function initEnv(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (env.apiBaseUrl) return;
  const response = await fetchImpl("/config.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(
      `Zerverless could not load /config.json (HTTP ${response.status}). For local development, copy apps/platform/.env.example to .env.local.`,
    );
  }
  Object.assign(env, parseRuntimeConfig(await response.json()));
}
