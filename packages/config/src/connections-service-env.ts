import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/connections`' AWS-connection HTTP handlers. */
export const connectionsServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  /** Zerverless's own account, pre-filled into the customer's CloudFormation template (ADR 014). */
  ZERVERLESS_ACCOUNT_ID: z.string().regex(/^\d{12}$/),
  /** Selects the `zerverless-connect-<stage>-*` principal prefix in the trust policy. */
  ZERVERLESS_STAGE: z.enum(["dev", "prod"]),
  /**
   * Where the published customer template is served from — a direct S3 URL
   * (e.g. https://<bucket>.s3.<region>.amazonaws.com), never a CloudFront
   * URL: CloudFormation's quick-create console rejects any templateURL that
   * isn't a supported S3 URL pattern (ADR 014 Amendment 2).
   */
  TEMPLATE_BASE_URL: z.string().url(),
});

export type ConnectionsServiceEnv = z.infer<typeof connectionsServiceEnvSchema>;

export function loadConnectionsServiceEnv(
  env: NodeJS.ProcessEnv = process.env,
): ConnectionsServiceEnv {
  return loadEnv(connectionsServiceEnvSchema, env);
}
