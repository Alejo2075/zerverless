import { investigationKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Investigation } from "@zerverless/domain";

interface InvestigationItem extends Investigation {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(investigation: Investigation): InvestigationItem {
  return { ...investigation, ...investigationKey(investigation.workspaceId, investigation.id) };
}

function fromItem(item: InvestigationItem): Investigation {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK, SK, ...investigation } = item;
  return investigation;
}

export class InvestigationRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, investigationId: string): Promise<Investigation | undefined> {
    const item = await this.table.get<InvestigationItem>(investigationKey(workspaceId, investigationId));
    return item ? fromItem(item) : undefined;
  }

  async create(investigation: Investigation): Promise<void> {
    await this.table.putIfNotExists(toItem(investigation));
  }

  async save(investigation: Investigation): Promise<void> {
    await this.table.put(toItem(investigation));
  }
}
