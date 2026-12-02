export type EnvironmentName = "dev" | "prod";

/**
 * `unconfigured` until an AWS account connection is assigned (Phase 4 —
 * Connect); `configured` once it has one, which is what makes discovery,
 * analysis, and deployment possible for this environment.
 */
export type EnvironmentStatus = "unconfigured" | "configured";

export const ENVIRONMENT_NAMES: readonly EnvironmentName[] = ["dev", "prod"];

export interface Environment {
  projectId: string;
  workspaceId: string;
  name: EnvironmentName;
  status: EnvironmentStatus;
  /** Set together with `region` when an AWS connection is assigned. */
  awsConnectionId?: string;
  region?: string;
  createdAt: string;
}

/**
 * Status is derived, never set independently — an environment with a
 * connection assigned is configured, one without is not. Keeping it derived
 * removes the possibility of a row claiming `configured` with no connection.
 */
export function deriveEnvironmentStatus(
  environment: Pick<Environment, "awsConnectionId" | "region">,
): EnvironmentStatus {
  return environment.awsConnectionId && environment.region ? "configured" : "unconfigured";
}
