import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

import { RemovalPolicy } from "aws-cdk-lib";
import { z } from "zod";

/**
 * A self-hosted Zerverless installation is configured per stage in
 * `zerverless.config.json` at the repo root (gitignored — copy
 * `zerverless.config.example.json`). Nothing installation-specific (account
 * ids, domains, emails) is hardcoded in this repository (ADR 036).
 */

export type Stage = "dev" | "prod";

export interface DomainConfig {
  /** Existing Route 53 public hosted zone — created outside this app, looked up by id. */
  hostedZoneId: string;
  zoneName: string;
  /** e.g. "app" -> app.<zoneName> (apps/platform) */
  platformSubdomain: string;
  /** e.g. "api" -> api.<zoneName> (ApiStack's HttpApi) */
  apiSubdomain: string;
  /**
   * e.g. "auth" -> auth.<zoneName> (the Cognito Hosted UI, ADR 011). Cognito
   * requires the parent domain (<zoneName>) to already resolve to an A record.
   */
  authSubdomain: string;
}

/**
 * Who may create an account on this installation (ADR 036). "invite-only"
 * (the default) lets an email sign up only if it is listed in `adminEmails`,
 * belongs to one of `allowedEmailDomains`, or has a pending workspace
 * invitation. "open" disables the check — only for trusted networks.
 */
export interface SignUpConfig {
  mode: "invite-only" | "open";
  adminEmails: string[];
  allowedEmailDomains: string[];
}

/**
 * Optional SES sender for workspace-invitation emails. Without it,
 * invitations still work — the invitee signs up with the invited email and
 * the membership is granted automatically — but no email is sent.
 *   - "address": verify `fromAddress` itself (SES emails a verification link).
 *   - "domain": verify the whole `domain.zoneName` with DKIM records (requires `domain`).
 *   - "existing": the identity is already verified outside this app; only grant send permission.
 */
export interface EmailConfig {
  fromAddress: string;
  identity: "address" | "domain" | "existing";
}

export interface StageConfig {
  stage: Stage;
  account?: string;
  region: string;
  statefulRemovalPolicy: RemovalPolicy;
  ephemeralRemovalPolicy: RemovalPolicy;
  retainData: boolean;
  terminationProtection: boolean;
  /** Real domain wiring (ACM + Route 53). Without it, every endpoint uses AWS's generated domains. */
  domain?: DomainConfig;
  /**
   * Cognito prefix domain (`<prefix>.auth.<region>.amazoncognito.com`) used
   * when `domain` is not set. Must be globally unique per region.
   */
  authDomainPrefix: string;
  /** Extra origins allowed as OAuth callbacks and by the API's CORS (local `pnpm dev`). */
  localDevOrigins: string[];
  signUp: SignUpConfig;
  email?: EmailConfig;
  /**
   * Bedrock cross-region inference profile ids, split by purpose (ADR 021,
   * ADR 025, ADR 032). Model access must be enabled once per account/region
   * in the Bedrock console — CDK can't do this.
   *   - planning: chat/spec-building and file-manifest planning.
   *   - codegen: per-file content generation and Optimize corrections.
   *   - analysis: Operate/Optimize findings and investigations.
   */
  bedrockPlanningModelId: string;
  bedrockCodegenModelId: string;
  bedrockAnalysisModelId: string;
}

const domainSchema = z.object({
  hostedZoneId: z.string().min(1),
  zoneName: z.string().min(1),
  platformSubdomain: z.string().min(1).default("app"),
  apiSubdomain: z.string().min(1).default("api"),
  authSubdomain: z.string().min(1).default("auth"),
});

const stageInputSchema = z.object({
  account: z
    .string()
    .regex(/^\d{12}$/)
    .optional(),
  region: z.string().min(1).optional(),
  domain: domainSchema.optional(),
  authDomainPrefix: z
    .string()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/)
    .optional(),
  localDevOrigins: z.array(z.url()).optional(),
  signUp: z
    .object({
      mode: z.enum(["invite-only", "open"]).default("invite-only"),
      adminEmails: z.array(z.email()).default([]),
      allowedEmailDomains: z.array(z.string().min(1)).default([]),
    })
    .optional(),
  email: z
    .object({
      fromAddress: z.email(),
      identity: z.enum(["address", "domain", "existing"]).default("address"),
    })
    .optional(),
  bedrock: z
    .object({
      planningModelId: z.string().min(1).optional(),
      codegenModelId: z.string().min(1).optional(),
      analysisModelId: z.string().min(1).optional(),
    })
    .optional(),
});

export type StageInput = z.input<typeof stageInputSchema>;

const configFileSchema = z.object({
  stages: z.object({ dev: stageInputSchema.optional(), prod: stageInputSchema.optional() }),
});

/**
 * Cheapest tier everywhere in dev; a stronger planner in prod. Overridable
 * per stage via `bedrock` in zerverless.config.json.
 */
const DEFAULT_MODELS: Record<Stage, { planning: string; codegen: string; analysis: string }> = {
  dev: {
    planning: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
    codegen: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
    analysis: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
  },
  prod: {
    planning: "us.anthropic.claude-opus-5",
    codegen: "us.anthropic.claude-sonnet-5",
    analysis: "us.anthropic.claude-sonnet-5",
  },
};

export function buildStageConfig(stage: Stage, rawInput: StageInput = {}): StageConfig {
  const input = stageInputSchema.parse(rawInput);
  const isProd = stage === "prod";
  const account = input.account ?? process.env.CDK_DEFAULT_ACCOUNT;
  const region = input.region ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1";
  // DnsStack issues one certificate in the stack's region, and CloudFront and
  // Cognito custom domains only accept us-east-1 certificates.
  if (input.domain && region !== "us-east-1") {
    throw new Error(`Stage "${stage}": a custom domain requires region us-east-1 (got ${region}).`);
  }
  if (input.email?.identity === "domain" && !input.domain) {
    throw new Error(`Stage "${stage}": email.identity "domain" requires a domain.`);
  }

  return {
    stage,
    account,
    region,
    statefulRemovalPolicy: isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    ephemeralRemovalPolicy: RemovalPolicy.DESTROY,
    retainData: isProd,
    terminationProtection: isProd,
    domain: input.domain,
    authDomainPrefix: input.authDomainPrefix ?? `zerverless-${stage}-${account ?? "local"}`,
    localDevOrigins: input.localDevOrigins ?? (isProd ? [] : ["http://localhost:5173"]),
    signUp: input.signUp ?? { mode: "invite-only", adminEmails: [], allowedEmailDomains: [] },
    email: input.email,
    bedrockPlanningModelId: input.bedrock?.planningModelId ?? DEFAULT_MODELS[stage].planning,
    bedrockCodegenModelId: input.bedrock?.codegenModelId ?? DEFAULT_MODELS[stage].codegen,
    bedrockAnalysisModelId: input.bedrock?.analysisModelId ?? DEFAULT_MODELS[stage].analysis,
  };
}

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
export const DEFAULT_CONFIG_PATH = join(REPO_ROOT, "zerverless.config.json");

/**
 * Reads one stage from zerverless.config.json (or `configPath`). A missing
 * file or stage falls back to defaults, so `cdk synth --context stage=dev`
 * works on a fresh clone.
 */
export function loadStageConfig(stageValue: unknown, configPath?: string): StageConfig {
  if (stageValue !== "dev" && stageValue !== "prod") {
    throw new Error("Missing or invalid stage. Use --context stage=dev|prod.");
  }
  const path = configPath
    ? isAbsolute(configPath)
      ? configPath
      : join(REPO_ROOT, configPath)
    : DEFAULT_CONFIG_PATH;
  if (!existsSync(path)) return buildStageConfig(stageValue);

  const file = configFileSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  return buildStageConfig(stageValue, file.stages[stageValue]);
}

/** Test fixtures: a dev stage on generated domains and a prod stage on a real domain. */
export const devConfig: StageConfig = buildStageConfig("dev", {
  account: "123456789012",
  region: "us-east-1",
  signUp: { adminEmails: ["admin@example.com"] },
});

export const prodConfig: StageConfig = buildStageConfig("prod", {
  account: "123456789012",
  region: "us-east-1",
  domain: {
    hostedZoneId: "Z0000000000000EXAMPLE",
    zoneName: "example.com",
    platformSubdomain: "app",
    apiSubdomain: "api",
    authSubdomain: "auth",
  },
  signUp: { allowedEmailDomains: ["example.com"] },
  email: { fromAddress: "no-reply@example.com", identity: "domain" },
});
