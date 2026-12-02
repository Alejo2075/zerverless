import type { CheckDefinition, Finding } from "@zerverless/domain";
import type { WorkloadResource } from "@zerverless/workload-model";

/**
 * Every check gets the current WorkloadModel's resources plus workspace
 * context and returns zero or more well-formed Findings (via
 * `@zerverless/agent`'s `buildFinding`). Detection logic is deterministic,
 * rule-based code (docs/architecture.md: "Each check should define...
 * Detection logic") — Bedrock only ever polishes a check's raw evidence
 * into prose afterward (ADR 033), it never decides whether a check fires.
 */
export interface CheckContext {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  resources: WorkloadResource[];
}

export interface Check {
  definition: CheckDefinition;
  detect(context: CheckContext): Finding[];
}
