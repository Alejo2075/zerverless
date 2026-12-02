import { environmentNameSchema } from "@zerverless/validation";
import { z } from "zod";

export const chatRoleSchema = z.enum(["user", "assistant"]);

export const chatMessageSchema = z.object({
  id: z.string(),
  role: chatRoleSchema,
  content: z.string(),
  createdAt: z.string(),
});
export type ChatMessageResponse = z.infer<typeof chatMessageSchema>;

export const applicationSpecServiceSchema = z.enum([
  "lambda",
  "api-gateway",
  "dynamodb",
  "sqs",
  "eventbridge",
  "cloudwatch",
  "step-functions",
  "sns",
  "s3",
  "cognito",
]);

export const applicationSpecFeatureSchema = z.object({
  name: z.string(),
  description: z.string(),
});

export const applicationSpecResourceSchema = z.object({
  logicalName: z.string(),
  service: applicationSpecServiceSchema,
  purpose: z.string(),
});
export type ApplicationSpecResource = z.infer<typeof applicationSpecResourceSchema>;

export const applicationSpecRelationshipSchema = z.object({
  from: z.string(),
  to: z.string(),
  kind: z.enum(["invokes", "triggers", "reads", "writes", "routes-to"]),
});

export const applicationSpecSchema = z.object({
  summary: z.string(),
  features: z.array(applicationSpecFeatureSchema),
  resources: z.array(applicationSpecResourceSchema),
  relationships: z.array(applicationSpecRelationshipSchema),
  estimatedAwsCostImpact: z.string(),
  estimatedUsage: z.string(),
  openQuestions: z.array(z.string()),
  ready: z.boolean(),
});
export type ApplicationSpecResponse = z.infer<typeof applicationSpecSchema>;

export const generationSessionStatusSchema = z.enum([
  "chatting",
  "spec-ready",
  "generating",
  "generated",
  "generation-failed",
]);

export const generationSessionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  status: generationSessionStatusSchema,
  messages: z.array(chatMessageSchema),
  currentSpec: applicationSpecSchema.optional(),
  generatedProjectId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GenerationSessionResponse = z.infer<typeof generationSessionSchema>;

export const startGenerationSessionRequestSchema = z.object({
  projectId: z.string(),
  environmentName: environmentNameSchema,
});
export type StartGenerationSessionRequest = z.infer<typeof startGenerationSessionRequestSchema>;

export const startGenerationSessionResponseSchema = z.object({
  session: generationSessionSchema,
});
export type StartGenerationSessionResponse = z.infer<typeof startGenerationSessionResponseSchema>;

export const sendGenerationMessageRequestSchema = z.object({
  content: z.string().min(1).max(4000),
});
export type SendGenerationMessageRequest = z.infer<typeof sendGenerationMessageRequestSchema>;

export const sendGenerationMessageResponseSchema = z.object({
  session: generationSessionSchema,
});
export type SendGenerationMessageResponse = z.infer<typeof sendGenerationMessageResponseSchema>;

/** `get-generation-session`'s handler wraps its response the same way `start`/`send` do. */
export const getGenerationSessionResponseSchema = z.object({
  session: generationSessionSchema,
});
export type GetGenerationSessionResponse = z.infer<typeof getGenerationSessionResponseSchema>;

export const generatedFileSchema = z.object({
  path: z.string(),
  sizeBytes: z.number(),
});
export type GeneratedFileResponse = z.infer<typeof generatedFileSchema>;

export const generationValidationResultSchema = z.object({
  cdkSynthPassed: z.boolean(),
  typeCheckPassed: z.boolean(),
  testsPassed: z.boolean(),
  messages: z.array(z.string()),
});

export const generatedProjectStatusSchema = z.enum(["generating", "ready", "failed"]);

export const generationErrorSchema = z.object({
  reason: z.string(),
  message: z.string(),
});

export const generatedProjectSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  generationSessionId: z.string(),
  status: generatedProjectStatusSchema,
  spec: applicationSpecSchema,
  files: z.array(generatedFileSchema),
  s3Bucket: z.string(),
  s3Prefix: z.string(),
  zipS3Key: z.string().optional(),
  validation: generationValidationResultSchema,
  error: generationErrorSchema.optional(),
  createdAt: z.string(),
  completedAt: z.string().optional(),
});
export type GeneratedProjectResponse = z.infer<typeof generatedProjectSchema>;

export const startGenerationResponseSchema = z.object({
  generatedProject: generatedProjectSchema,
});
export type StartGenerationResponse = z.infer<typeof startGenerationResponseSchema>;

export const getGeneratedProjectResponseSchema = z.object({
  generatedProject: generatedProjectSchema,
});
export type GetGeneratedProjectResponse = z.infer<typeof getGeneratedProjectResponseSchema>;

export const getGeneratedFileRequestSchema = z.object({
  path: z.string(),
});
export type GetGeneratedFileRequest = z.infer<typeof getGeneratedFileRequestSchema>;

/** A short-lived presigned S3 URL — the browser fetches the file directly, never proxied through the Lambda. */
export const getGeneratedFileResponseSchema = z.object({
  downloadUrl: z.string(),
});
export type GetGeneratedFileResponse = z.infer<typeof getGeneratedFileResponseSchema>;

export const downloadGeneratedProjectResponseSchema = z.object({
  downloadUrl: z.string(),
});
export type DownloadGeneratedProjectResponse = z.infer<typeof downloadGeneratedProjectResponseSchema>;

export const generationDeploymentStatusSchema = z.enum([
  "starting",
  "assuming-role",
  "installing",
  "synthesizing",
  "deploying",
  "capturing-outputs",
  "succeeded",
  "failed",
]);

export const generationDeploymentOutputSchema = z.object({
  key: z.string(),
  value: z.string(),
});

export const generationDeploymentSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  generatedProjectId: z.string(),
  awsConnectionId: z.string(),
  status: generationDeploymentStatusSchema,
  codeBuildRunId: z.string().optional(),
  logsUrl: z.string().optional(),
  outputs: z.array(generationDeploymentOutputSchema),
  requestedBy: z.string(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  error: generationErrorSchema.optional(),
});
export type GenerationDeploymentResponse = z.infer<typeof generationDeploymentSchema>;

export const startGenerationDeploymentResponseSchema = z.object({
  deployment: generationDeploymentSchema,
});
export type StartGenerationDeploymentResponse = z.infer<typeof startGenerationDeploymentResponseSchema>;

export const getGenerationDeploymentResponseSchema = z.object({
  deployment: generationDeploymentSchema,
});
export type GetGenerationDeploymentResponse = z.infer<typeof getGenerationDeploymentResponseSchema>;
