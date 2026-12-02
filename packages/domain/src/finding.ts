/**
 * Shared by Operate and Optimize (ADR 008, ADR 029) — both are implemented
 * by `services/insights` and both produce this same entity, tagged by
 * `source`. Never created directly by a service other than `services/insights`.
 */

export type FindingSource = "operate" | "optimize";
export type FindingType = "incident" | "anomaly" | "opportunity";
export type FindingCategory =
  | "cost"
  | "security"
  | "reliability"
  | "performance"
  | "scalability"
  | "observability";
export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";
export type FindingConfidence = "high" | "medium" | "low";
export type FindingStatus = "open" | "investigating" | "correction-proposed" | "resolved" | "dismissed";

export type FindingEvidenceKind = "log" | "metric" | "config" | "deployment" | "trace";

export interface FindingEvidenceItem {
  kind: FindingEvidenceKind;
  summary: string;
  /** Reference into InsightsEvidenceBucket — raw payloads never pass through Step Functions state or DynamoDB. */
  s3Ref?: string;
}

export interface Finding {
  id: string;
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
  relatedResources: string[];
  relatedFindingIds: string[];
  status: FindingStatus;
  /** Set once Optimize (or, in future, Operate) generates a correction — always via services/deployment. */
  changePlanId?: string;
  /** Set for source: "optimize" findings — which packages/checks module, at which version, produced this. */
  checkId?: string;
  checkVersion?: string;
  createdAt: string;
  updatedAt: string;
}

const TERMINAL_STATUSES: readonly FindingStatus[] = ["resolved", "dismissed"];

export function isFindingTerminal(status: FindingStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
