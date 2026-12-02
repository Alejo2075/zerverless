import { discoveryKey, discoveryPartitionKey, discoveryProjectEnvironmentGsi1Pk } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Discovery } from "@zerverless/domain";

interface DiscoveryItem extends Discovery {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  [key: string]: unknown;
}

function toItem(discovery: Discovery): DiscoveryItem {
  return {
    ...discovery,
    ...discoveryKey(discovery.workspaceId, discovery.id),
    GSI1PK: discoveryProjectEnvironmentGsi1Pk(discovery.projectId, discovery.environmentName),
    GSI1SK: discovery.startedAt,
  };
}

function fromItem(item: DiscoveryItem): Discovery {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    environmentName: item.environmentName,
    awsConnectionId: item.awsConnectionId,
    status: item.status,
    resourceCounts: item.resourceCounts,
    error: item.error,
    startedAt: item.startedAt,
    completedAt: item.completedAt,
  };
}

export class DiscoveryRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, discoveryId: string): Promise<Discovery | undefined> {
    const item = await this.table.get<DiscoveryItem>(discoveryKey(workspaceId, discoveryId));
    return item ? fromItem(item) : undefined;
  }

  async create(discovery: Discovery): Promise<void> {
    await this.table.putIfNotExists(toItem(discovery));
  }

  /** Full-item write: discovery records are small and always read before being written. */
  async save(discovery: Discovery): Promise<void> {
    await this.table.put(toItem(discovery));
  }

  async listForWorkspace(workspaceId: string): Promise<Discovery[]> {
    const items = await this.table.queryByPartitionKey<DiscoveryItem>(
      discoveryPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }
}
