import type { EnvironmentResponse } from "@zerverless/contracts";
import type { Environment } from "@zerverless/domain";

/** One place that decides what an Environment looks like over the wire. */
export function toEnvironmentResponse(environment: Environment): EnvironmentResponse {
  return {
    projectId: environment.projectId,
    name: environment.name,
    status: environment.status,
    awsConnectionId: environment.awsConnectionId,
    region: environment.region,
  };
}
