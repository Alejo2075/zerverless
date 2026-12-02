import { environmentKey, environmentPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Environment } from "@zerverless/domain";

/** Read-only view of `services/identity`'s Environment entity (ADR 007) — `services/generation` never writes it. */
export class EnvironmentReader {
  constructor(private readonly table: TableClient) {}

  async get(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<Environment | undefined> {
    return this.table.get<Environment>(environmentKey(workspaceId, projectId, environmentName));
  }

  async listForWorkspace(workspaceId: string): Promise<Environment[]> {
    return this.table.queryByPartitionKey<Environment>(environmentPartitionKey(workspaceId));
  }
}
