import { awsConnectionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

/**
 * Read-only view of `services/connections`' AwsConnection entity (ADR 007).
 * Discovery only ever reads `readRoleArn`/`externalId`/`status` — it must
 * never touch `deploymentRoleArn` (ADR 004: discovery uses the read role only).
 */
export class AwsConnectionReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    return this.table.get<AwsConnection>(awsConnectionKey(workspaceId, connectionId));
  }
}
