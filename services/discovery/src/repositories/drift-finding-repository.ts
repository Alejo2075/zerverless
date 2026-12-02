import { driftFindingKey, driftFindingPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { DriftFinding } from "@zerverless/domain";

interface DriftFindingItem extends DriftFinding {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(finding: DriftFinding): DriftFindingItem {
  return {
    ...finding,
    ...driftFindingKey(finding.workspaceId, finding.projectId, finding.environmentName, finding.id),
  };
}

function fromItem(item: DriftFindingItem): DriftFinding {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    environmentName: item.environmentName,
    resourceId: item.resourceId,
    driftType: item.driftType,
    expected: item.expected,
    actual: item.actual,
    detectedAt: item.detectedAt,
    discoveryId: item.discoveryId,
  };
}

/**
 * Each discovery run replaces the prior findings for its project+environment
 * in place (`replaceAll`) — drift is a current-state snapshot, not an
 * accumulating log; stale findings for a resource that's back in sync would
 * otherwise linger forever.
 */
export class DriftFindingRepository {
  constructor(private readonly table: TableClient) {}

  async listForEnvironment(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<DriftFinding[]> {
    const items = await this.table.queryByPartitionKey<DriftFindingItem>(
      driftFindingPartitionKey(workspaceId, projectId, environmentName),
    );
    return items.map(fromItem);
  }

  async replaceAll(
    workspaceId: string,
    projectId: string,
    environmentName: string,
    findings: DriftFinding[],
  ): Promise<void> {
    const existing = await this.listForEnvironment(workspaceId, projectId, environmentName);
    for (const finding of existing) {
      await this.table.delete(
        driftFindingKey(workspaceId, projectId, environmentName, finding.id),
      );
    }
    for (const finding of findings) {
      await this.table.put(toItem(finding));
    }
  }
}
