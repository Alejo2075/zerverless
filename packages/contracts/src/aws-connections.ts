import {
  awsAccountIdSchema,
  awsRegionSchema,
  bootstrapQualifierSchema,
  connectionNameSchema,
  iamRoleArnSchema,
} from "@zerverless/validation";
import { z } from "zod";

export const awsConnectionStatusSchema = z.enum([
  "pending",
  "validating",
  "connected",
  "degraded",
  "failed",
  "revoked",
]);
export type AwsConnectionStatusValue = z.infer<typeof awsConnectionStatusSchema>;

export const createAwsConnectionRequestSchema = z.object({
  displayName: connectionNameSchema,
  awsAccountId: awsAccountIdSchema,
  allowedRegions: z.array(awsRegionSchema).min(1).max(10),
  bootstrapQualifier: bootstrapQualifierSchema.optional(),
  enableCostExplorer: z.boolean().optional().default(false),
});
export type CreateAwsConnectionRequest = z.infer<typeof createAwsConnectionRequestSchema>;

/**
 * The role ARNs come back from the customer's CloudFormation stack outputs, so
 * they arrive in a second request after the stack is created — not at creation
 * time. `deploymentRoleArn` stays optional: read-only adoption is a supported
 * end state (ADR 004), not an incomplete setup.
 */
export const updateAwsConnectionRequestSchema = z.object({
  displayName: connectionNameSchema.optional(),
  readRoleArn: iamRoleArnSchema.optional(),
  deploymentRoleArn: iamRoleArnSchema.nullable().optional(),
  allowedRegions: z.array(awsRegionSchema).min(1).max(10).optional(),
});
export type UpdateAwsConnectionRequest = z.infer<typeof updateAwsConnectionRequestSchema>;

export const awsConnectionCheckSchema = z.object({
  id: z.enum([
    "assume-read-role",
    "read-role-identity",
    "read-permissions",
    "region-access",
    "template-version",
    "assume-deployment-role",
    "deployment-role-identity",
    "cdk-bootstrap",
    "role-separation",
  ]),
  label: z.string(),
  status: z.enum(["passed", "failed", "skipped"]),
  remediation: z.string().optional(),
  detail: z.string().optional(),
});
export type AwsConnectionCheckResponse = z.infer<typeof awsConnectionCheckSchema>;

export const awsConnectionValidationReportSchema = z.object({
  validatedAt: z.string(),
  status: awsConnectionStatusSchema,
  checks: z.array(awsConnectionCheckSchema),
});
export type AwsConnectionValidationReportResponse = z.infer<
  typeof awsConnectionValidationReportSchema
>;

/**
 * Deliberately has no field that could carry AWS credentials — ADR 004
 * forbids returning temporary credentials to browser clients, and the schema
 * is where that is made structurally impossible rather than merely intended.
 * `externalId` is present only for workspace admins; handlers omit it for
 * everyone else.
 */
export const awsConnectionResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  awsAccountId: z.string(),
  displayName: z.string(),
  readRoleArn: z.string().optional(),
  deploymentRoleArn: z.string().optional(),
  externalId: z.string().optional(),
  templateVersion: z.number(),
  bootstrapQualifier: z.string(),
  allowedRegions: z.array(z.string()),
  status: awsConnectionStatusSchema,
  lastValidatedAt: z.string().optional(),
  lastValidation: awsConnectionValidationReportSchema.optional(),
  createdAt: z.string(),
  createdBy: z.string(),
});
export type AwsConnectionResponse = z.infer<typeof awsConnectionResponseSchema>;

/** Everything the setup screen needs to walk the customer through the template launch. */
export const awsConnectionSetupResponseSchema = z.object({
  connection: awsConnectionResponseSchema,
  launchStackUrl: z.string(),
  templateUrl: z.string(),
  expectedReadRoleArn: z.string(),
  expectedDeploymentRoleArn: z.string(),
});
export type AwsConnectionSetupResponse = z.infer<typeof awsConnectionSetupResponseSchema>;

export const listAwsConnectionsResponseSchema = z.object({
  connections: z.array(awsConnectionResponseSchema),
});
export type ListAwsConnectionsResponse = z.infer<typeof listAwsConnectionsResponseSchema>;

export const deleteAwsConnectionResponseSchema = z.object({
  id: z.string(),
  status: awsConnectionStatusSchema,
});
export type DeleteAwsConnectionResponse = z.infer<typeof deleteAwsConnectionResponseSchema>;
