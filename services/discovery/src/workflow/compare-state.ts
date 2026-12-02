import { randomUUID } from "node:crypto";

import {
  assumeCustomerRole,
  collectResourceTags,
  createDocumentClient,
  createEventBridgeClient,
  detectDriftForRegion,
  mapPhysicalResourcesToStacks,
  publishEvent,
  Table,
} from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { DISCOVERY_COMPLETED_DETAIL_TYPE, DISCOVERY_EVENT_SOURCE } from "@zerverless/contracts";
import type { DriftFinding, ResourceCounts } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";
import { associateResources, deriveAppName } from "@zerverless/workload-model";
import type { WorkloadResource } from "@zerverless/workload-model";

import { DiscoveryRepository } from "../repositories/discovery-repository.js";
import { DriftFindingRepository } from "../repositories/drift-finding-repository.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { WorkloadModelRepository } from "../repositories/workload-model-repository.js";

import { advanceDiscovery } from "./discovery-status.js";
import type { NormalizeOutput } from "./normalize.js";

export type CompareStateOutput = { discoveryId: string; status: "completed" };

function countByService(resources: WorkloadResource[]): ResourceCounts {
  const counts: ResourceCounts = {};
  for (const resource of resources) {
    counts[resource.service] = (counts[resource.service] ?? 0) + 1;
  }
  return counts;
}

/**
 * Compares live AWS state against CloudFormation's own record (ADR 019),
 * associates each resource with a tracked `Environment` by account+region,
 * attaches each resource's real tags and the app they identify (ADR 020 —
 * the basis for "By workload" grouping, not the relationship graph), and
 * attaches the owning CloudFormation stack as a secondary organizational
 * level. Resources that belong to no CloudFormation stack at all can't be
 * checked for drift by this API and are only surfaced as "unassociated" if
 * they also don't match a tracked environment — a documented gap, not a bug
 * (ADR 019 Consequences).
 *
 * Also does what were previously three separate Step Functions
 * states/Lambdas (StoreWorkloadModel, ProduceFindings) in this same
 * invocation, and returns only a tiny summary. The enriched resource array
 * — every resource's real tags plus AWS's own `aws:cloudformation:*` tags —
 * is large enough on an account with a few hundred resources that passing
 * it through Step Functions state (even just as one task's own return
 * value, the same failure mode `normalize.ts` merged away) tripped the
 * 256KB per-state-transition limit. Persisting it directly, in the same
 * Lambda that computed it, keeps it out of Step Functions state entirely.
 */
export function createCompareStateHandler(deps: {
  discoveries: DiscoveryRepository;
  environments: EnvironmentReader;
  workloadModels: WorkloadModelRepository;
  driftFindings: DriftFindingRepository;
  eventBus: ReturnType<typeof createEventBridgeClient>;
  eventBusName: string;
}) {
  return async (input: NormalizeOutput): Promise<CompareStateOutput> => {
    await advanceDiscovery(deps.discoveries, input.workspaceId, input.discoveryId, "comparing-state");

    const session = await assumeCustomerRole({
      roleArn: input.roleArn,
      externalId: input.externalId,
      region: input.region,
      sessionName: `zerverless-discovery-drift-${input.discoveryId}`.slice(0, 64),
    });
    const drifts = await detectDriftForRegion(session.credentials, input.region);
    const stacksByPhysicalId = await mapPhysicalResourcesToStacks(session.credentials, input.region);
    const tagsByArn = await collectResourceTags(session.credentials, input.region);

    const environments = await deps.environments.listForWorkspace(input.workspaceId);
    const associated = associateResources(
      input.resources,
      environments
        .filter((env) => env.awsConnectionId === input.awsConnectionId && env.region)
        .map((env) => ({
          projectId: env.projectId,
          environmentName: env.name,
          awsAccountId: input.roleArn.split(":")[4] ?? "",
          region: env.region as string,
        })),
    );
    const resources = associated.map((resource) => {
      const tags = tagsByArn.get(resource.arn) ?? resource.tags;
      return {
        ...resource,
        tags,
        appName: deriveAppName(tags),
        stackName: findOwningStack(resource, stacksByPhysicalId),
      };
    });

    const resourceByArn = new Map(resources.map((r) => [r.arn, r]));
    const now = new Date().toISOString();
    const driftFindings: DriftFinding[] = [];
    for (const drift of drifts) {
      if (drift.driftStatus !== "MODIFIED" && drift.driftStatus !== "DELETED") continue;
      const resource = drift.physicalResourceId ? resourceByArn.get(drift.physicalResourceId) : undefined;
      driftFindings.push({
        id: `drift_${randomUUID()}`,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        environmentName: input.environmentName,
        resourceId: resource?.id ?? `unresolved_${drift.stackName}_${drift.logicalResourceId}`,
        driftType: drift.driftStatus === "MODIFIED" ? "modified" : "deleted",
        expected:
          drift.driftStatus === "MODIFIED"
            ? Object.fromEntries(
                drift.propertyDifferences.map((d) => [d.propertyPath, d.expectedValue]),
              )
            : undefined,
        actual:
          drift.driftStatus === "MODIFIED"
            ? Object.fromEntries(
                drift.propertyDifferences.map((d) => [d.propertyPath, d.actualValue]),
              )
            : undefined,
        detectedAt: now,
        discoveryId: input.discoveryId,
      });
    }

    await advanceDiscovery(deps.discoveries, input.workspaceId, input.discoveryId, "storing");
    const existingModel = await deps.workloadModels.get(
      input.workspaceId,
      input.projectId,
      input.environmentName,
    );
    await deps.workloadModels.save({
      id: existingModel?.id ?? `wlm_${randomUUID()}`,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      resources,
      relationships: input.relationships,
      status: "ready",
      lastDiscoveryId: input.discoveryId,
      createdAt: existingModel?.createdAt ?? now,
      updatedAt: now,
    });

    await advanceDiscovery(
      deps.discoveries,
      input.workspaceId,
      input.discoveryId,
      "producing-findings",
    );
    await deps.driftFindings.replaceAll(
      input.workspaceId,
      input.projectId,
      input.environmentName,
      driftFindings,
    );

    const discovery = await advanceDiscovery(
      deps.discoveries,
      input.workspaceId,
      input.discoveryId,
      "completed",
    );
    const completedAt = new Date().toISOString();
    await deps.discoveries.save({
      ...discovery,
      resourceCounts: countByService(resources),
      completedAt,
    });

    await publishEvent(deps.eventBus, {
      eventBusName: deps.eventBusName,
      source: DISCOVERY_EVENT_SOURCE,
      detailType: DISCOVERY_COMPLETED_DETAIL_TYPE,
      detail: {
        discoveryId: input.discoveryId,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        environmentName: input.environmentName,
        status: "completed",
        completedAt,
      },
    });

    return { discoveryId: input.discoveryId, status: "completed" };
  };
}

/**
 * CloudFormation's `PhysicalResourceId` isn't the same shape for every
 * resource type — often an ARN (Lambda, SNS, Step Functions), sometimes a
 * bare name (DynamoDB table, S3 bucket), sometimes a URL (SQS queue) or an
 * opaque ID (API Gateway). Tries the identifiers this collector already has
 * before falling back to substring matches for the URL/ID cases, rather
 * than requiring an exact-shape match per service.
 */
function findOwningStack(
  resource: WorkloadResource,
  stacksByPhysicalId: Map<string, string>,
): string | undefined {
  const direct = stacksByPhysicalId.get(resource.arn) ?? stacksByPhysicalId.get(resource.name);
  if (direct) return direct;

  for (const [physicalId, stackName] of stacksByPhysicalId) {
    if (resource.arn.endsWith(physicalId) || physicalId.endsWith(`/${resource.name}`)) {
      return stackName;
    }
  }
  return undefined;
}

const env = loadDiscoveryServiceEnv();
createTelemetry("discovery-compare-state");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createCompareStateHandler({
  discoveries: new DiscoveryRepository(table),
  environments: new EnvironmentReader(table),
  workloadModels: new WorkloadModelRepository(table),
  driftFindings: new DriftFindingRepository(table),
  eventBus: createEventBridgeClient(),
  eventBusName: env.EVENT_BUS_NAME,
});
