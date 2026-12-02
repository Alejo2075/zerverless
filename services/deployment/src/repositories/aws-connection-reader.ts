import { awsConnectionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

/**
 * Read-only view of `services/connections`' AwsConnection entity (ADR 007).
 * `services/deployment` is now the ONLY service allowed to read
 * `deploymentRoleArn` for the purpose of assuming it (via the CodeBuild
 * deploy role) — `services/generation`'s own copy of this reader lost that
 * responsibility when its deploy trigger was retired (ADR 027).
 */
export class AwsConnectionReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    return this.table.get<AwsConnection>(awsConnectionKey(workspaceId, connectionId));
  }
}
