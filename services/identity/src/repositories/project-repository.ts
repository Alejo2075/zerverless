import { projectGsi1Pk, projectKey, projectPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { Project } from "@zerverless/domain";

interface ProjectItem extends Project {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  [key: string]: unknown;
}

function toItem(project: Project): ProjectItem {
  return {
    ...project,
    ...projectKey(project.workspaceId, project.id),
    GSI1PK: projectGsi1Pk(project.id),
    GSI1SK: projectGsi1Pk(project.id),
  };
}

function fromItem(item: ProjectItem): Project {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    name: item.name,
    slug: item.slug,
    createdAt: item.createdAt,
  };
}

export class ProjectRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, projectId: string): Promise<Project | undefined> {
    const item = await this.table.get<ProjectItem>(projectKey(workspaceId, projectId));
    return item ? fromItem(item) : undefined;
  }

  async listForWorkspace(workspaceId: string): Promise<Project[]> {
    const items = await this.table.queryByPartitionKey<ProjectItem>(
      projectPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }

  async create(project: Project): Promise<void> {
    await this.table.putIfNotExists(toItem(project));
  }
}
