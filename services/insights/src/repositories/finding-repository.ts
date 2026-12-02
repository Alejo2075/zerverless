import { findingKey, findingPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Finding } from "@zerverless/domain";

interface FindingItem extends Finding {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(finding: Finding): FindingItem {
  return { ...finding, ...findingKey(finding.workspaceId, finding.projectId, finding.environmentName, finding.id) };
}

function fromItem(item: FindingItem): Finding {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK, SK, ...finding } = item;
  return finding;
}

export class FindingRepository {
  constructor(private readonly table: TableClient) {}

  async get(
    workspaceId: string,
    projectId: string,
    environmentName: string,
    findingId: string,
  ): Promise<Finding | undefined> {
    const item = await this.table.get<FindingItem>(findingKey(workspaceId, projectId, environmentName, findingId));
    return item ? fromItem(item) : undefined;
  }

  async create(finding: Finding): Promise<void> {
    await this.table.putIfNotExists(toItem(finding));
  }

  async save(finding: Finding): Promise<void> {
    await this.table.put(toItem(finding));
  }

  async listForProjectEnvironment(
    workspaceId: string,
    projectId: string,
    environmentName: string,
  ): Promise<Finding[]> {
    const items = await this.table.queryByPartitionKey<FindingItem>(
      findingPartitionKey(workspaceId, projectId, environmentName),
    );
    return items.map(fromItem);
  }
}
