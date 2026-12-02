import { generatedProjectKey, generatedProjectPartitionKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { GeneratedProject } from "@zerverless/domain";

interface GeneratedProjectItem extends GeneratedProject {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function toItem(project: GeneratedProject): GeneratedProjectItem {
  return { ...project, ...generatedProjectKey(project.workspaceId, project.id) };
}

function fromItem(item: GeneratedProjectItem): GeneratedProject {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    environmentName: item.environmentName,
    generationSessionId: item.generationSessionId,
    status: item.status,
    spec: item.spec,
    files: item.files,
    s3Bucket: item.s3Bucket,
    s3Prefix: item.s3Prefix,
    zipS3Key: item.zipS3Key,
    validation: item.validation,
    error: item.error,
    createdAt: item.createdAt,
    completedAt: item.completedAt,
  };
}

export class GeneratedProjectRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, generatedProjectId: string): Promise<GeneratedProject | undefined> {
    const item = await this.table.get<GeneratedProjectItem>(
      generatedProjectKey(workspaceId, generatedProjectId),
    );
    return item ? fromItem(item) : undefined;
  }

  async create(project: GeneratedProject): Promise<void> {
    await this.table.putIfNotExists(toItem(project));
  }

  /** Full-item write: `save` is how the workflow reports each stage's progress. */
  async save(project: GeneratedProject): Promise<void> {
    await this.table.put(toItem(project));
  }

  async listForWorkspace(workspaceId: string): Promise<GeneratedProject[]> {
    const items = await this.table.queryByPartitionKey<GeneratedProjectItem>(
      generatedProjectPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }
}
