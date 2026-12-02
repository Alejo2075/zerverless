import { environmentNameSchema } from "@zerverless/validation";
import { z } from "zod";

import { findingConfidenceSchema } from "./findings.js";

export const investigationStatusSchema = z.enum(["collecting", "analyzing", "completed", "failed"]);

export const investigationHypothesisSchema = z.object({
  statement: z.string(),
  confidence: findingConfidenceSchema,
});

export const investigationErrorSchema = z.object({ reason: z.string(), message: z.string() });

export const investigationSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  question: z.string(),
  status: investigationStatusSchema,
  facts: z.array(z.string()),
  hypotheses: z.array(investigationHypothesisSchema),
  probableCauses: z.array(z.string()),
  recommendedNextActions: z.array(z.string()),
  findingIds: z.array(z.string()),
  error: investigationErrorSchema.optional(),
  createdAt: z.string(),
  completedAt: z.string().optional(),
});
export type InvestigationResponse = z.infer<typeof investigationSchema>;

export const startInvestigationRequestSchema = z.object({
  projectId: z.string(),
  environmentName: environmentNameSchema,
  question: z.string().min(1).max(2000),
});
export type StartInvestigationRequest = z.infer<typeof startInvestigationRequestSchema>;

export const startInvestigationResponseSchema = z.object({ investigation: investigationSchema });
export type StartInvestigationResponse = z.infer<typeof startInvestigationResponseSchema>;

export const getInvestigationResponseSchema = z.object({ investigation: investigationSchema });
export type GetInvestigationResponse = z.infer<typeof getInvestigationResponseSchema>;
