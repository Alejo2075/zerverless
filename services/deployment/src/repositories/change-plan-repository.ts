import { changePlanKey, changePlanPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { ChangePlan } from "@zerverless/domain";

interface ChangePlanItem extends ChangePlan {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(plan: ChangePlan): ChangePlanItem {
  return { ...plan, ...changePlanKey(plan.workspaceId, plan.id) };
}

function fromItem(item: ChangePlanItem): ChangePlan {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK, SK, ...plan } = item;
  return plan;
}

export class ChangePlanRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, changePlanId: string): Promise<ChangePlan | undefined> {
    const item = await this.table.get<ChangePlanItem>(changePlanKey(workspaceId, changePlanId));
    return item ? fromItem(item) : undefined;
  }

  async create(plan: ChangePlan): Promise<void> {
    await this.table.putIfNotExists(toItem(plan));
  }

  async save(plan: ChangePlan): Promise<void> {
    await this.table.put(toItem(plan));
  }

  async listForWorkspace(workspaceId: string): Promise<ChangePlan[]> {
    const items = await this.table.queryByPartitionKey<ChangePlanItem>(changePlanPartitionKey(workspaceId));
    return items.map(fromItem);
  }
}
