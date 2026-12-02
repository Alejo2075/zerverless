import { z } from "zod";

export const findingSourceSchema = z.enum(["operate", "optimize"]);
export const findingTypeSchema = z.enum(["incident", "anomaly", "opportunity"]);
export const findingCategorySchema = z.enum([
  "cost",
  "security",
  "reliability",
  "performance",
  "scalability",
  "observability",
]);
export const findingSeveritySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export const findingConfidenceSchema = z.enum(["high", "medium", "low"]);
export const findingStatusSchema = z.enum([
  "open",
  "investigating",
  "correction-proposed",
  "resolved",
  "dismissed",
]);

export const findingEvidenceItemSchema = z.object({
  kind: z.enum(["log", "metric", "config", "deployment", "trace"]),
  summary: z.string(),
  s3Ref: z.string().optional(),
});

export const findingSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  source: findingSourceSchema,
  type: findingTypeSchema,
  category: findingCategorySchema,
  severity: findingSeveritySchema,
  confidence: findingConfidenceSchema,
  evidence: z.array(findingEvidenceItemSchema),
  impact: z.string(),
  explanation: z.string(),
  recommendation: z.string(),
  relatedResources: z.array(z.string()),
  relatedFindingIds: z.array(z.string()),
  status: findingStatusSchema,
  changePlanId: z.string().optional(),
  checkId: z.string().optional(),
  checkVersion: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FindingResponse = z.infer<typeof findingSchema>;

export const listFindingsResponseSchema = z.object({ findings: z.array(findingSchema) });
export type ListFindingsResponse = z.infer<typeof listFindingsResponseSchema>;

export const getFindingResponseSchema = z.object({ finding: findingSchema });
export type GetFindingResponse = z.infer<typeof getFindingResponseSchema>;

export const updateFindingStatusRequestSchema = z.object({
  status: z.enum(["resolved", "dismissed"]),
});
export type UpdateFindingStatusRequest = z.infer<typeof updateFindingStatusRequestSchema>;

export const updateFindingStatusResponseSchema = z.object({ finding: findingSchema });
export type UpdateFindingStatusResponse = z.infer<typeof updateFindingStatusResponseSchema>;

export const generateCorrectionResponseSchema = z.object({ finding: findingSchema });
export type GenerateCorrectionResponse = z.infer<typeof generateCorrectionResponseSchema>;

export const checkDefinitionSchema = z.object({
  id: z.string(),
  version: z.string(),
  category: findingCategorySchema,
  title: z.string(),
  description: z.string(),
  supportedResourceTypes: z.array(z.string()),
  requiredData: z.array(z.string()),
  supportsCorrection: z.boolean(),
});
export type CheckDefinitionResponse = z.infer<typeof checkDefinitionSchema>;

export const listChecksResponseSchema = z.object({ checks: z.array(checkDefinitionSchema) });
export type ListChecksResponse = z.infer<typeof listChecksResponseSchema>;

export const runOptimizationScanRequestSchema = z.object({
  projectId: z.string(),
  environmentName: z.enum(["dev", "prod"]),
});
export type RunOptimizationScanRequest = z.infer<typeof runOptimizationScanRequestSchema>;

export const runOptimizationScanResponseSchema = z.object({ findings: z.array(findingSchema) });
export type RunOptimizationScanResponse = z.infer<typeof runOptimizationScanResponseSchema>;
