import { deploymentKey, deploymentPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Deployment } from "@zerverless/domain";

interface DeploymentItem extends Deployment {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(deployment: Deployment): DeploymentItem {
  return { ...deployment, ...deploymentKey(deployment.workspaceId, deployment.id) };
}

function fromItem(item: DeploymentItem): Deployment {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK, SK, ...deployment } = item;
  return deployment;
}

/**
 * Note: this repository is used by `services/deployment`'s own handlers
 * only. The CodeBuild buildspec's status/output-reporting scripts write to
 * this same key pattern directly, outside the service's Lambda runtime —
 * same approach as ADR 022, generalized (ADR 027).
 */
export class DeploymentRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, deploymentId: string): Promise<Deployment | undefined> {
    const item = await this.table.get<DeploymentItem>(deploymentKey(workspaceId, deploymentId));
    return item ? fromItem(item) : undefined;
  }

  async create(deployment: Deployment): Promise<void> {
    await this.table.putIfNotExists(toItem(deployment));
  }

  async save(deployment: Deployment): Promise<void> {
    await this.table.put(toItem(deployment));
  }

  async listForWorkspace(workspaceId: string): Promise<Deployment[]> {
    const items = await this.table.queryByPartitionKey<DeploymentItem>(deploymentPartitionKey(workspaceId));
    return items.map(fromItem);
  }
}
