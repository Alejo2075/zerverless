import { createDocumentClient, createEventBridgeClient, publishEvent, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { GENERATION_COMPLETED_DETAIL_TYPE, GENERATION_EVENT_SOURCE } from "@zerverless/contracts";
import { validationPassed } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";

import type { ValidateGeneratedProjectOutput } from "./validate-generated-project.js";

export type StoreGeneratedProjectOutput = { generatedProjectId: string; status: "ready" | "failed" };

export function createStoreGeneratedProjectHandler(deps: {
  generatedProjects: GeneratedProjectRepository;
  sessions: GenerationSessionRepository;
  eventBus: ReturnType<typeof createEventBridgeClient>;
  eventBusName: string;
}) {
  return async (input: ValidateGeneratedProjectOutput): Promise<StoreGeneratedProjectOutput> => {
    // Ready only if the project typechecks, its tests pass, and it synthesizes (ADR 026).
    const status = validationPassed(input.validation) ? "ready" : "failed";
    const completedAt = new Date().toISOString();

    await deps.generatedProjects.save({
      id: input.generatedProjectId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      generationSessionId: input.generationSessionId,
      status,
      spec: input.spec,
      files: input.files,
      s3Bucket: input.s3Bucket,
      s3Prefix: input.s3Prefix,
      validation: input.validation,
      error: status === "failed" ? { reason: "validation-failed", message: input.validation.messages.join(" ") } : undefined,
      createdAt: completedAt,
      completedAt,
    });

    const session = await deps.sessions.get(input.workspaceId, input.generationSessionId);
    if (session) {
      await deps.sessions.save({
        ...session,
        status: status === "ready" ? "generated" : "generation-failed",
        generatedProjectId: input.generatedProjectId,
        updatedAt: completedAt,
      });
    }

    await publishEvent(deps.eventBus, {
      eventBusName: deps.eventBusName,
      source: GENERATION_EVENT_SOURCE,
      detailType: GENERATION_COMPLETED_DETAIL_TYPE,
      detail: {
        generatedProjectId: input.generatedProjectId,
        generationSessionId: input.generationSessionId,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        environmentName: input.environmentName,
        status,
        completedAt,
      },
    });

    return { generatedProjectId: input.generatedProjectId, status };
  };
}

const env = loadGenerationServiceEnv();
createTelemetry("generation-store-generated-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createStoreGeneratedProjectHandler({
  generatedProjects: new GeneratedProjectRepository(table),
  sessions: new GenerationSessionRepository(table),
  eventBus: createEventBridgeClient(),
  eventBusName: env.EVENT_BUS_NAME,
});
