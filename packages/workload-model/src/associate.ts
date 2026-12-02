import type { WorkloadResource } from "./resource.js";

export interface EnvironmentAccountRegion {
  projectId: string;
  environmentName: string;
  awsAccountId: string;
  region: string;
}

/**
 * A resource is "associated" when its account+region matches exactly one
 * tracked `Environment` (owned by `services/identity`, read directly per ADR
 * 007/010). Resources matching none are "unassociated" and kept, not dropped
 * — surfaced separately in the UI rather than silently ignored.
 */
export function associateResources(
  resources: WorkloadResource[],
  environments: EnvironmentAccountRegion[],
): WorkloadResource[] {
  const byAccountRegion = new Map(
    environments.map((env) => [`${env.awsAccountId}#${env.region}`, env]),
  );
  return resources.map((resource) => {
    const match = byAccountRegion.get(`${resource.accountId}#${resource.region}`);
    if (!match) return { ...resource, associationStatus: "unassociated" };
    return {
      ...resource,
      associationStatus: "associated",
      projectId: match.projectId,
      environmentName: match.environmentName,
    };
  });
}
