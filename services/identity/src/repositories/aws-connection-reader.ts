import { awsConnectionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

/**
 * Read-only view of `services/connections`' AwsConnection entity.
 *
 * The mirror image of that service's MembershipReader: ADR 007 lets any service
 * read any entity directly from the shared table, and forbids writing one it
 * does not own. Assigning a connection to an environment writes Environment,
 * which identity owns, so the whole operation stays here — no synchronous
 * service-to-service call in either direction.
 */
export class AwsConnectionReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    return this.table.get<AwsConnection>(awsConnectionKey(workspaceId, connectionId));
  }
}
