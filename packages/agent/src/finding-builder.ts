import { randomUUID } from "node:crypto";

import type {
  Finding,
  FindingCategory,
  FindingConfidence,
  FindingEvidenceItem,
  FindingSeverity,
  FindingSource,
  FindingType,
} from "@zerverless/domain";

/**
 * Shared by both Operate's investigation workflow and Optimize's check
 * runner — the one place a well-formed `Finding` gets assembled, so the two
 * flows can't drift into producing differently-shaped results (ADR 029).
 */
export interface BuildFindingInput {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  source: FindingSource;
  type: FindingType;
  category: FindingCategory;
  severity: FindingSeverity;
  confidence: FindingConfidence;
  evidence: FindingEvidenceItem[];
  impact: string;
  explanation: string;
  recommendation: string;
  relatedResources?: string[];
  relatedFindingIds?: string[];
  checkId?: string;
  checkVersion?: string;
}

export function buildFinding(input: BuildFindingInput): Finding {
  const now = new Date().toISOString();
  return {
    id: `finding_${randomUUID()}`,
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    environmentName: input.environmentName,
    source: input.source,
    type: input.type,
    category: input.category,
    severity: input.severity,
    confidence: input.confidence,
    evidence: input.evidence,
    impact: input.impact,
    explanation: input.explanation,
    recommendation: input.recommendation,
    relatedResources: input.relatedResources ?? [],
    relatedFindingIds: input.relatedFindingIds ?? [],
    status: "open",
    checkId: input.checkId,
    checkVersion: input.checkVersion,
    createdAt: now,
    updatedAt: now,
  };
}
