import { generatedProjectKey } from "@zerverless/aws";
import type { TableClient } from "@zerverless/aws";
import type { GeneratedProject } from "@zerverless/domain";

/**
 * Read-only view of `services/generation`'s GeneratedProject entity (ADR
 * 007) — the source content `create-change-plan-from-generated-project.ts`
 * turns into a `ChangePlan`'s `applicationCodeChanges`/`cdkChanges` manifest.
 */
export class GeneratedProjectReader {
  constructor(private readonly table: TableClient) {}

  async get(workspaceId: string, generatedProjectId: string): Promise<GeneratedProject | undefined> {
    return this.table.get<GeneratedProject>(generatedProjectKey(workspaceId, generatedProjectId));
  }
}
