import type { ResourceRelationship, WorkloadResource } from "@zerverless/workload-model";

export type WorkloadModelStatus = "discovering" | "ready" | "failed";

export interface WorkloadModel {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  resources: WorkloadResource[];
  relationships: ResourceRelationship[];
  status: WorkloadModelStatus;
  lastDiscoveryId?: string;
  createdAt: string;
  updatedAt: string;
}

/** `driftType` distinguishes what CloudFormation's own drift detection reported (ADR 019). */
export type DriftType = "modified" | "deleted" | "unmanaged";

export interface DriftFinding {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  resourceId: string;
  driftType: DriftType;
  /** Property-level diffs for "modified"; absent for "deleted"/"unmanaged". */
  expected?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  detectedAt: string;
  discoveryId: string;
}
