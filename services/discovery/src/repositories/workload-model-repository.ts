import { workloadModelKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { WorkloadModel } from "@zerverless/domain";

interface WorkloadModelItem extends WorkloadModel {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(model: WorkloadModel): WorkloadModelItem {
  return { ...model, ...workloadModelKey(model.workspaceId, model.projectId, model.environmentName) };
}

function fromItem(item: WorkloadModelItem): WorkloadModel {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    environmentName: item.environmentName,
    resources: item.resources,
    relationships: item.relationships,
    status: item.status,
    lastDiscoveryId: item.lastDiscoveryId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/** One workload model per project+environment — a fresh discovery run replaces it in place rather than versioning it. */
export class WorkloadModelRepository {
  constructor(private readonly table: TableClient) {}

  async get(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<WorkloadModel | undefined> {
    const item = await this.table.get<WorkloadModelItem>(
      workloadModelKey(workspaceId, projectId, environmentName),
    );
    return item ? fromItem(item) : undefined;
  }

  async save(model: WorkloadModel): Promise<void> {
    await this.table.put(toItem(model));
  }
}
