import { DomainError } from "./errors.js";
import type { GeneratedFile } from "./generation.js";

/**
 * The reviewable, AI-generated set of proposed modifications (docs/product.md
 * → Change Plans; docs/architecture.md's domain model). Owned by
 * `services/deployment` from "ready-for-review" onward; the producing
 * service (services/generation or services/insights) owns it through
 * "draft"/"validating".
 */
export type ChangePlanStatus =
  | "draft"
  | "validating"
  | "ready-for-review"
  | "approved"
  | "deploying"
  | "verifying"
  | "completed"
  | "rejected"
  | "failed"
  | "cancelled";

/** Every Change Plan is produced by exactly one of Create, Operate, or Optimize — never created directly. */
export type ChangePlanOrigin = "generation" | "insights-operate" | "insights-optimize";

export type ChangePlanDiffChangeKind = "add" | "modify" | "remove";

export interface ChangePlanDiffEntry {
  resourceType: string;
  logicalId: string;
  changeKind: ChangePlanDiffChangeKind;
  detail: string;
}

export interface ChangePlanValidationResult {
  cdkSynthPassed: boolean;
  typeCheckPassed: boolean;
  testsPassed: boolean;
  messages: string[];
}

/** True only when every validation check passed — typecheck, tests, and cdk synth. */
export function validationPassed(
  validation: Pick<ChangePlanValidationResult, "cdkSynthPassed" | "typeCheckPassed" | "testsPassed"> | undefined,
): boolean {
  return Boolean(validation?.cdkSynthPassed && validation.typeCheckPassed && validation.testsPassed);
}

export interface ChangePlanStep {
  description: string;
}

export interface ChangePlan {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  origin: ChangePlanOrigin;
  /** GeneratedProject id for `"generation"`; Finding id for `"insights-operate"`/`"insights-optimize"`. */
  originId: string;
  status: ChangePlanStatus;
  title: string;
  summary: string;
  /** Where the full project's content (not just this plan's changed files) lives in S3 — manifest-only in this record (ADR 024). */
  s3Bucket: string;
  s3Prefix: string;
  applicationCodeChanges: GeneratedFile[];
  cdkChanges: GeneratedFile[];
  configurationChanges: GeneratedFile[];
  iamChanges: string[];
  affectedResources: string[];
  infrastructureDiff: ChangePlanDiffEntry[];
  validation?: ChangePlanValidationResult;
  /** Informational only — Bedrock usage is billed to the installation's own AWS account; there is no billing gate (ADR 036). */
  estimatedAwsCostImpact: string;
  estimatedUsage: string;
  deploymentSteps: ChangePlanStep[];
  verificationSteps: ChangePlanStep[];
  rollbackInformation: string;
  requestedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  /** The deployment that ran when this plan was approved. */
  deploymentId?: string;
  completedAt?: string;
  rejectedReason?: string;
  error?: { reason: string; message: string; recovery?: string };
  createdAt: string;
  updatedAt: string;
}

const TERMINAL_STATUSES: readonly ChangePlanStatus[] = ["completed", "rejected", "failed", "cancelled"];

const ALLOWED_TRANSITIONS: Record<ChangePlanStatus, readonly ChangePlanStatus[]> = {
  draft: ["validating", "failed", "cancelled"],
  validating: ["ready-for-review", "failed", "cancelled"],
  "ready-for-review": ["approved", "rejected", "cancelled"],
  approved: ["deploying", "cancelled"],
  deploying: ["verifying", "failed"],
  verifying: ["completed", "failed"],
  completed: [],
  rejected: [],
  failed: [],
  cancelled: [],
};

export function canTransitionChangePlan(from: ChangePlanStatus, to: ChangePlanStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertChangePlanTransition(from: ChangePlanStatus, to: ChangePlanStatus): void {
  if (!canTransitionChangePlan(from, to)) {
    const reason = TERMINAL_STATUSES.includes(from)
      ? `"${from}" is a terminal status.`
      : `"${from}" cannot become "${to}".`;
    throw new DomainError(reason, "INVALID_CHANGE_PLAN_TRANSITION");
  }
}

export function isChangePlanTerminal(status: ChangePlanStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
