import { assertDiscoveryTransition } from "@zerverless/domain";
import type { Discovery, DiscoveryStatus } from "@zerverless/domain";

import type { DiscoveryRepository } from "../repositories/discovery-repository.js";

/** Every workflow task handler calls this at its start to record which pipeline stage is now running (docs/architecture.md — Discovery Architecture; ADR 018). */
export async function advanceDiscovery(
  discoveries: DiscoveryRepository,
  workspaceId: string,
  discoveryId: string,
  to: DiscoveryStatus,
): Promise<Discovery> {
  const discovery = await discoveries.get(workspaceId, discoveryId);
  if (!discovery) throw new Error(`Discovery "${discoveryId}" was not found.`);
  assertDiscoveryTransition(discovery.status, to);
  const updated: Discovery = { ...discovery, status: to };
  await discoveries.save(updated);
  return updated;
}
