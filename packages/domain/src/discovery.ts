import { DomainError } from "./errors.js";

/**
 * Mirrors the fixed pipeline in docs/architecture.md's Discovery Architecture
 * section. Each state maps to one Step Functions state (ADR 018).
 */
export type DiscoveryStatus =
  | "requested"
  | "assuming-role"
  | "collecting"
  | "normalizing"
  | "building-relationships"
  | "comparing-state"
  | "storing"
  | "producing-findings"
  | "completed"
  | "failed";

export type DiscoveryFailureReason =
  | "role-not-readable"
  | "assume-role-failed"
  | "workflow-error";

export interface DiscoveryError {
  reason: DiscoveryFailureReason;
  message: string;
}

/** Per-service resource counts — a quick summary without loading the full workload model. */
export type ResourceCounts = Record<string, number>;

export interface Discovery {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  awsConnectionId: string;
  status: DiscoveryStatus;
  resourceCounts?: ResourceCounts;
  error?: DiscoveryError;
  startedAt: string;
  completedAt?: string;
}

const TERMINAL_STATUSES: readonly DiscoveryStatus[] = ["completed", "failed"];

const ALLOWED_TRANSITIONS: Record<DiscoveryStatus, readonly DiscoveryStatus[]> = {
  requested: ["assuming-role", "failed"],
  "assuming-role": ["collecting", "failed"],
  collecting: ["normalizing", "failed"],
  normalizing: ["building-relationships", "failed"],
  "building-relationships": ["comparing-state", "failed"],
  "comparing-state": ["storing", "failed"],
  storing: ["producing-findings", "failed"],
  "producing-findings": ["completed", "failed"],
  completed: [],
  failed: [],
};

export function canTransitionDiscovery(from: DiscoveryStatus, to: DiscoveryStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertDiscoveryTransition(from: DiscoveryStatus, to: DiscoveryStatus): void {
  if (!canTransitionDiscovery(from, to)) {
    const reason = TERMINAL_STATUSES.includes(from)
      ? `"${from}" is a terminal status.`
      : `"${from}" cannot become "${to}".`;
    throw new DomainError(reason, "INVALID_DISCOVERY_TRANSITION");
  }
}

export function isDiscoveryTerminal(status: DiscoveryStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
