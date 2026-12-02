import { createDocumentClient, createEventBridgeClient, publishEvent, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { GENERATION_COMPLETED_DETAIL_TYPE, GENERATION_EVENT_SOURCE } from "@zerverless/contracts";
import { createTelemetry } from "@zerverless/observability";

import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";

export interface MarkGenerationFailedInput {
  generatedProjectId: string;
  generationSessionId: string;
  workspaceId: string;
  projectId?: string;
  environmentName?: string;
  workflowError?: { Error?: string; Cause?: string };
}

/**
 * The Catch target wired to every top-level state in `GenerationWorkflow`,
 * same role as `services/discovery`'s `mark-discovery-failed.ts` (ADR 018
 * pattern) — whatever fails, both the project and its session end in a
 * terminal "failed" status rather than being left stuck in-progress.
 */
export function createMarkGenerationFailedHandler(deps: {
  generatedProjects: GeneratedProjectRepository;
  sessions: GenerationSessionRepository;
  eventBus: ReturnType<typeof createEventBridgeClient>;
  eventBusName: string;
}) {
  return async (input: MarkGenerationFailedInput): Promise<void> => {
    const project = await deps.generatedProjects.get(input.workspaceId, input.generatedProjectId);
    if (!project || project.status === "ready" || project.status === "failed") return;

    const completedAt = new Date().toISOString();
    await deps.generatedProjects.save({
      ...project,
      status: "failed",
      error: { reason: "workflow-error", message: input.workflowError?.Error ?? "Generation failed." },
      completedAt,
    });

    const session = await deps.sessions.get(input.workspaceId, input.generationSessionId);
    if (session) {
      await deps.sessions.save({ ...session, status: "generation-failed", updatedAt: completedAt });
    }

    await publishEvent(deps.eventBus, {
      eventBusName: deps.eventBusName,
      source: GENERATION_EVENT_SOURCE,
      detailType: GENERATION_COMPLETED_DETAIL_TYPE,
      detail: {
        generatedProjectId: input.generatedProjectId,
        generationSessionId: input.generationSessionId,
        workspaceId: input.workspaceId,
        projectId: project.projectId,
        environmentName: project.environmentName,
        status: "failed",
        completedAt,
      },
    });
  };
}

const env = loadGenerationServiceEnv();
createTelemetry("generation-mark-generation-failed");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createMarkGenerationFailedHandler({
  generatedProjects: new GeneratedProjectRepository(table),
  sessions: new GenerationSessionRepository(table),
  eventBus: createEventBridgeClient(),
  eventBusName: env.EVENT_BUS_NAME,
});
