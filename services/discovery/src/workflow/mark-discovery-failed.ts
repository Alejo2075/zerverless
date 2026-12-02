import { createDocumentClient, createEventBridgeClient, publishEvent, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { DISCOVERY_COMPLETED_DETAIL_TYPE, DISCOVERY_EVENT_SOURCE } from "@zerverless/contracts";
import { createTelemetry } from "@zerverless/observability";

import { DiscoveryRepository } from "../repositories/discovery-repository.js";

export interface MarkDiscoveryFailedInput {
  discoveryId: string;
  workspaceId: string;
  projectId?: string;
  environmentName?: string;
  workflowError?: { Error?: string; Cause?: string };
}

/**
 * The Catch target wired to every top-level state in `DiscoveryWorkflow`
 * (ADR 018) — whatever fails, the discovery record ends in a terminal
 * "failed" status with a redacted reason rather than being left stuck
 * in-progress forever.
 */
export function createMarkDiscoveryFailedHandler(deps: {
  discoveries: DiscoveryRepository;
  eventBus: ReturnType<typeof createEventBridgeClient>;
  eventBusName: string;
}) {
  return async (input: MarkDiscoveryFailedInput): Promise<void> => {
    const discovery = await deps.discoveries.get(input.workspaceId, input.discoveryId);
    if (!discovery || discovery.status === "completed" || discovery.status === "failed") return;

    const completedAt = new Date().toISOString();
    await deps.discoveries.save({
      ...discovery,
      status: "failed",
      error: { reason: "workflow-error", message: input.workflowError?.Error ?? "Discovery failed." },
      completedAt,
    });

    await publishEvent(deps.eventBus, {
      eventBusName: deps.eventBusName,
      source: DISCOVERY_EVENT_SOURCE,
      detailType: DISCOVERY_COMPLETED_DETAIL_TYPE,
      detail: {
        discoveryId: input.discoveryId,
        workspaceId: input.workspaceId,
        projectId: discovery.projectId,
        environmentName: discovery.environmentName,
        status: "failed",
        completedAt,
      },
    });
  };
}

const env = loadDiscoveryServiceEnv();
createTelemetry("discovery-mark-discovery-failed");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createMarkDiscoveryFailedHandler({
  discoveries: new DiscoveryRepository(table),
  eventBus: createEventBridgeClient(),
  eventBusName: env.EVENT_BUS_NAME,
});
