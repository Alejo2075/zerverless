import {
  environmentKey,
  environmentPartitionKey,
  projectEnvironmentSkPrefix,
} from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Environment, EnvironmentName } from "@zerverless/domain";

interface EnvironmentItem extends Environment {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(environment: Environment): EnvironmentItem {
  return {
    ...environment,
    ...environmentKey(environment.workspaceId, environment.projectId, environment.name),
  };
}

function fromItem(item: EnvironmentItem): Environment {
  return {
    projectId: item.projectId,
    workspaceId: item.workspaceId,
    name: item.name,
    status: item.status,
    awsConnectionId: item.awsConnectionId,
    region: item.region,
    createdAt: item.createdAt,
  };
}

export class EnvironmentRepository {
  constructor(private readonly table: TableClient) {}

  async listForProject(workspaceId: string, projectId: string): Promise<Environment[]> {
    const items = await this.table.queryByPartitionKey<EnvironmentItem>(
      environmentPartitionKey(workspaceId),
      projectEnvironmentSkPrefix(projectId),
    );
    return items.map(fromItem);
  }

  async get(
    workspaceId: string,
    projectId: string,
    name: EnvironmentName,
  ): Promise<Environment | undefined> {
    const item = await this.table.get<EnvironmentItem>(
      environmentKey(workspaceId, projectId, name),
    );
    return item ? fromItem(item) : undefined;
  }

  async create(environment: Environment): Promise<void> {
    await this.table.putIfNotExists(toItem(environment));
  }

  /** Full-item write — environments are small and always read before written. */
  async save(environment: Environment): Promise<void> {
    await this.table.put(toItem(environment));
  }
}
