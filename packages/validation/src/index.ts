import { z } from "zod";

export const emailSchema = z.email();

/** Matches the shape produced by `@zerverless/domain`'s `slugify`. */
export const slugSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "must be lowercase alphanumeric segments separated by hyphens",
  );

export const workspaceNameSchema = z.string().trim().min(1).max(60);

export const projectNameSchema = z.string().trim().min(1).max(60);

export const workspaceTypeSchema = z.enum(["personal", "shared"]);

export const workspaceRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);

export const environmentNameSchema = z.enum(["dev", "prod"]);

/**
 * Client-side pre-validation only, mirroring the Cognito User Pool password
 * policy (ADR 009). The pool itself is the source of truth at sign-up time.
 */
export const passwordSchema = z
  .string()
  .min(12)
  .regex(/[a-z]/, "must contain a lowercase letter")
  .regex(/[A-Z]/, "must contain an uppercase letter")
  .regex(/[0-9]/, "must contain a number")
  .regex(/[^a-zA-Z0-9]/, "must contain a symbol");

// --- AWS connections (Phase 4 — Connect) ---

export const awsAccountIdSchema = z.string().regex(/^\d{12}$/, "must be a 12-digit AWS account id");

/**
 * Region codes are validated by shape, not against a fixed list: AWS adds
 * regions regularly, and a hardcoded list would reject a valid region until
 * someone remembered to update it. An unreachable region is caught by
 * connection validation, which calls the region for real.
 */
export const awsRegionSchema = z
  .string()
  .regex(/^[a-z]{2}(-gov)?-[a-z]+-\d$/, "must be an AWS region code, e.g. eu-west-1");

export const iamRoleArnSchema = z
  .string()
  .regex(/^arn:aws[a-z-]*:iam::\d{12}:role\/.+$/, "must be an IAM role ARN");

export const connectionNameSchema = z.string().trim().min(1).max(60);

/** CDK's bootstrap qualifier: exactly 10 lowercase alphanumerics (ADR 015). */
export const bootstrapQualifierSchema = z
  .string()
  .regex(/^[a-z0-9]{1,10}$/, "must be 1-10 lowercase alphanumeric characters");
