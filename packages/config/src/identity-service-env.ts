import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/identity`'s workspace/project HTTP handlers. */
export const identityServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  USER_POOL_ID: z.string().min(1),
  USER_POOL_CLIENT_ID: z.string().min(1),
  /** create-invitation.ts's SES sender. Empty string disables invitation emails (ADR 036). */
  EMAIL_FROM_ADDRESS: z.string().default(""),
  /** apps/platform's own URL — used to build the invitation-acceptance link emailed to a not-yet-registered invitee. */
  PLATFORM_URL: z.string().min(1),
});

export type IdentityServiceEnv = z.infer<typeof identityServiceEnvSchema>;

export function loadIdentityServiceEnv(env: NodeJS.ProcessEnv = process.env): IdentityServiceEnv {
  return loadEnv(identityServiceEnvSchema, env);
}

/**
 * Environment contract for `services/identity`'s Cognito PostConfirmation
 * trigger — table access only. Deliberately separate from
 * identityServiceEnvSchema: this handler doesn't publish events or read the
 * User Pool, so IdentityStack (infrastructure/src/stacks/identity-stack.ts)
 * doesn't wire EVENT_BUS_NAME/USER_POOL_ID/USER_POOL_CLIENT_ID into it —
 * requiring them here made the trigger fail at every cold start.
 */
export const postConfirmationEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
});

export type PostConfirmationEnv = z.infer<typeof postConfirmationEnvSchema>;

export function loadPostConfirmationEnv(env: NodeJS.ProcessEnv = process.env): PostConfirmationEnv {
  return loadEnv(postConfirmationEnvSchema, env);
}

export interface SignUpPolicy {
  mode: "invite-only" | "open";
  /** Lowercased. */
  adminEmails: string[];
  /** Lowercased, without "@". */
  allowedEmailDomains: string[];
}

const commaList = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean),
  );

/** Environment contract for `services/identity`'s Cognito PreSignUp trigger (ADR 036). */
export const preSignUpEnvSchema = z
  .object({
    TABLE_NAME: z.string().min(1),
    GSI1_NAME: z.string().min(1),
    SIGN_UP_MODE: z.enum(["invite-only", "open"]).default("invite-only"),
    ADMIN_EMAILS: commaList,
    ALLOWED_EMAIL_DOMAINS: commaList,
  })
  .transform((env) => ({
    TABLE_NAME: env.TABLE_NAME,
    GSI1_NAME: env.GSI1_NAME,
    policy: {
      mode: env.SIGN_UP_MODE,
      adminEmails: env.ADMIN_EMAILS,
      allowedEmailDomains: env.ALLOWED_EMAIL_DOMAINS,
    } satisfies SignUpPolicy,
  }));

export type PreSignUpEnv = z.output<typeof preSignUpEnvSchema>;

export function loadPreSignUpEnv(env: NodeJS.ProcessEnv = process.env): PreSignUpEnv {
  return loadEnv(preSignUpEnvSchema, env);
}
