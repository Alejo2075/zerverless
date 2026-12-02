import { assumeCustomerRole, collectService } from "@zerverless/aws";
import { createTelemetry } from "@zerverless/observability";
import type { SupportedResourceService } from "@zerverless/workload-model";

export interface CollectResourcesInput {
  service: SupportedResourceService;
  roleArn: string;
  externalId: string;
  region: string;
  discoveryId: string;
}

/**
 * One Map-state branch per supported service (ADR 018) — this Lambda is
 * invoked once per service with a different `service` input, so one
 * throttled/erroring service doesn't fail the other nine branches. Assumes
 * its own short-lived session rather than reusing one passed through state.
 */
export function createCollectResourcesHandler() {
  return async (input: CollectResourcesInput) => {
    const session = await assumeCustomerRole({
      roleArn: input.roleArn,
      externalId: input.externalId,
      region: input.region,
      sessionName: `zerverless-discovery-collect-${input.discoveryId}`.slice(0, 64),
    });
    const accountId = input.roleArn.split(":")[4] ?? "";
    return collectService(input.service, session.credentials, input.region, accountId);
  };
}

createTelemetry("discovery-collect-resources");

export const handler = createCollectResourcesHandler();
