import { workloadModelKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { WorkloadModel } from "@zerverless/domain";

/** Cross-service read of services/discovery's WorkloadModel entity — narrow, read-only IAM grant (ADR 030). */
export class WorkloadModelReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, projectId: string, environmentName: string): Promise<WorkloadModel | undefined> {
    return this.table.get<WorkloadModel>(workloadModelKey(workspaceId, projectId, environmentName));
  }
}
