import { awsConnectionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

/** Read-only — services/insights only ever assumes the READ role (never deploymentRoleArn), enforcing the "no direct deploy" principle at the type level (it never even reads that field's purpose). */
export class AwsConnectionReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    return this.table.get<AwsConnection>(awsConnectionKey(workspaceId, connectionId));
  }
}
