import { deploymentPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Deployment } from "@zerverless/domain";

/** Cross-service, read-only view of services/deployment's Deployment entity — Operate's "deployment history" telemetry source. */
export class DeploymentReader {
  constructor(private readonly table: TableClient) {}

  async listForWorkspace(workspaceId: string): Promise<Deployment[]> {
    return this.table.queryByPartitionKey<Deployment>(deploymentPartitionKey(workspaceId));
  }
}
