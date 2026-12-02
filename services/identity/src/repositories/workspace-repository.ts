import { workspaceKey, workspaceSlugGsi1Pk } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Workspace } from "@zerverless/domain";

interface WorkspaceItem extends Workspace {
  PK: string;
  SK: string;
  GSI1PK: string;
  [key: string]: unknown;
}

function toItem(workspace: Workspace): WorkspaceItem {
  return {
    ...workspace,
    ...workspaceKey(workspace.id),
    GSI1PK: workspaceSlugGsi1Pk(workspace.slug),
  };
}

function fromItem(item: WorkspaceItem): Workspace {
  return {
    id: item.id,
    name: item.name,
    slug: item.slug,
    type: item.type,
    ownerId: item.ownerId,
    createdAt: item.createdAt,
  };
}

export class WorkspaceRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string): Promise<Workspace | undefined> {
    const item = await this.table.get<WorkspaceItem>(workspaceKey(workspaceId));
    return item ? fromItem(item) : undefined;
  }

  async findBySlug(slug: string): Promise<Workspace | undefined> {
    const items = await this.table.queryGsi1<WorkspaceItem>(workspaceSlugGsi1Pk(slug));
    return items[0] ? fromItem(items[0]) : undefined;
  }

  async create(workspace: Workspace): Promise<void> {
    await this.table.putIfNotExists(toItem(workspace));
  }

  /** Full-item overwrite — used for renames. Slug is never changed here, so existing links stay valid. */
  async save(workspace: Workspace): Promise<void> {
    await this.table.put(toItem(workspace));
  }

  async remove(workspaceId: string): Promise<void> {
    await this.table.delete(workspaceKey(workspaceId));
  }
}
