import {
  generationSessionKey,
  generationSessionPartitionKey,
  generationSessionProjectEnvironmentGsi1Pk,
} from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { GenerationSession } from "@zerverless/domain";

interface GenerationSessionItem extends GenerationSession {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  [key: string]: unknown;
}

function toItem(session: GenerationSession): GenerationSessionItem {
  return {
    ...session,
    ...generationSessionKey(session.workspaceId, session.id),
    GSI1PK: generationSessionProjectEnvironmentGsi1Pk(session.projectId, session.environmentName),
    GSI1SK: session.createdAt,
  };
}

function fromItem(item: GenerationSessionItem): GenerationSession {
  return {
    id: item.id,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    environmentName: item.environmentName,
    status: item.status,
    messages: item.messages,
    currentSpec: item.currentSpec,
    generatedProjectId: item.generatedProjectId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export class GenerationSessionRepository {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, sessionId: string): Promise<GenerationSession | undefined> {
    const item = await this.table.get<GenerationSessionItem>(
      generationSessionKey(workspaceId, sessionId),
    );
    return item ? fromItem(item) : undefined;
  }

  async create(session: GenerationSession): Promise<void> {
    await this.table.putIfNotExists(toItem(session));
  }

  /** Full-item write: sessions are small and always read before being written. */
  async save(session: GenerationSession): Promise<void> {
    await this.table.put(toItem(session));
  }

  async listForWorkspace(workspaceId: string): Promise<GenerationSession[]> {
    const items = await this.table.queryByPartitionKey<GenerationSessionItem>(
      generationSessionPartitionKey(workspaceId),
    );
    return items.map(fromItem);
  }
}
