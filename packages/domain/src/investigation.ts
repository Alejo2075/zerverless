import type { FindingConfidence } from "./finding.js";

/** Operate's ad-hoc "explain this" flow — owned by `services/insights`. */
export type InvestigationStatus = "collecting" | "analyzing" | "completed" | "failed";

export interface InvestigationHypothesis {
  statement: string;
  confidence: FindingConfidence;
}

export interface Investigation {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  /** User's free-text question, or "auto" for an alarm/anomaly-triggered investigation. */
  question: string;
  status: InvestigationStatus;
  facts: string[];
  hypotheses: InvestigationHypothesis[];
  probableCauses: string[];
  recommendedNextActions: string[];
  findingIds: string[];
  error?: { reason: string; message: string };
  createdAt: string;
  completedAt?: string;
}
