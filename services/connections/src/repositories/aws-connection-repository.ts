import {
  awsConnectionAccountGsi1Pk,
  awsConnectionKey,
  awsConnectionPartitionKey,
} from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { AwsConnection } from "@zerverless/domain";

interface AwsConnectionItem extends AwsConnection {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  [key: string]: unknown;
}

function toItem(connection: AwsConnection): AwsConnectionItem {
  return {
    ...connection,
    ...awsConnectionKey(connection.workspaceId, connection.id),
    GSI1PK: awsConnectionAccountGsi1Pk(connection.awsAccountId),
    GSI1SK: `WORKSPACE#${connection.workspaceId}`,
  };
}

function fromItem(item: AwsConnectionItem): AwsConnection {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    awsAccountId: item.awsAccountId,
    displayName: item.displayName,
    readRoleArn: item.readRoleArn,
    deploymentRoleArn: item.deploymentRoleArn,
    externalId: item.externalId,
    connectionSuffix: item.connectionSuffix,
    templateVersion: item.templateVersion,
    bootstrapQualifier: item.bootstrapQualifier,
    costExplorerEnabled: item.costExplorerEnabled,
    allowedRegions: item.allowedRegions,
    status: item.status,
    lastValidatedAt: item.lastValidatedAt,
    lastValidation: item.lastValidation,
    createdAt: item.createdAt,
    createdBy: item.createdBy,
  };
}

export class AwsConnectionRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, connectionId: string): Promise<AwsConnection | undefined> {
    const item = await this.table.get<AwsConnectionItem>(
      awsConnectionKey(workspaceId, connectionId),
    );
    return item ? fromItem(item) : undefined;
  }

  async listForWorkspace(workspaceId: string): Promise<AwsConnection[]> {
    const items = await this.table.queryByPartitionKey<AwsConnectionItem>(
      awsConnectionPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }

  /**
   * Every workspace that has connected this AWS account. Used to reject a
   * duplicate connection within one workspace — the same account connected by
   * two different workspaces is legitimate (an agency managing a client's
   * account), so the check is scoped, not global.
   */
  async findByAwsAccount(awsAccountId: string): Promise<AwsConnection[]> {
    const items = await this.table.queryGsi1<AwsConnectionItem>(
      awsConnectionAccountGsi1Pk(awsAccountId),
    );
    return items.map(fromItem);
  }

  async create(connection: AwsConnection): Promise<void> {
    await this.table.putIfNotExists(toItem(connection));
  }

  /** Full-item write: connections are small and always read before being written. */
  async save(connection: AwsConnection): Promise<void> {
    await this.table.put(toItem(connection));
  }

  async delete(workspaceId: string, connectionId: string): Promise<void> {
    await this.table.delete(awsConnectionKey(workspaceId, connectionId));
  }
}
