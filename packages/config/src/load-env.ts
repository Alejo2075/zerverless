import type { z } from "zod";

/**
 * Parses `process.env` (or any string-keyed record) against a Zod schema,
 * failing fast at cold start rather than surfacing a confusing error deep in
 * a handler the first time a missing variable is actually used.
 */
export function loadEnv<Schema extends z.ZodType>(
  schema: Schema,
  env: NodeJS.ProcessEnv = process.env,
): z.infer<Schema> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration: ${result.error.message}`);
  }
  return result.data;
}
