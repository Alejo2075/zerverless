import { awsConnectionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

/**
 * Read-only view of `services/connections`' AwsConnection entity (ADR 007).
 * Unlike `services/discovery`'s copy, `services/generation`'s deploy step
 * (§4 of the Phase 6 plan) legitimately reads `deploymentRoleArn` too — it's
 * the one caller in this service allowed to, since ADR 004's read/deploy
 * role separation is about which role gets *assumed* for which purpose, not
 * about which service may read the connection record.
 */
export class AwsConnectionReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    return this.table.get<AwsConnection>(awsConnectionKey(workspaceId, connectionId));
  }
}
