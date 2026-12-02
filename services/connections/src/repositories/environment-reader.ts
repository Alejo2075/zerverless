import { environmentPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Environment } from "@zerverless/domain";

/**
 * Read-only view of `services/identity`'s Environment entity.
 *
 * ADR 007 forbids writing another service's entity type but explicitly allows
 * reading it directly from the shared table through a defined access pattern —
 * no network call, no service-to-service coupling. There is deliberately no
 * write method here; assigning a connection to an environment is an
 * identity route (see docs/plans/phase-4-connect.md).
 */
export class EnvironmentReader {
  constructor(private readonly table: TableClient) {}

  /** Environments in this workspace currently pinned to a given connection. */
  async listUsingConnection(workspaceId: string, connectionId: string): Promise<Environment[]> {
    const items = await this.table.queryByPartitionKey<Environment>(
      environmentPartitionKey(workspaceId),
    );
    return items.filter((environment) => environment.awsConnectionId === connectionId);
  }
}
