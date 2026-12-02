import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import type { ApplicationSpec } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GeneratedProjectRepository } from "../../src/repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { createMarkGenerationFailedHandler } from "../../src/workflow/mark-generation-failed.js";

const spec: ApplicationSpec = {
  summary: "test",
  features: [],
  resources: [],
  relationships: [],
  estimatedAwsCostImpact: "",
  estimatedUsage: "",
  openQuestions: [],
  ready: true,
};

describe("mark-generation-failed workflow step", () => {
  let table: InMemoryTable;
  let eventSend: ReturnType<typeof vi.fn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    eventSend = vi.fn().mockResolvedValue({});

    await table.put({
      PK: "WORKSPACE#ws_1#GENERATEDPROJECT",
      SK: "GENPROJECT#proj_gen_1",
      id: "proj_gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      generationSessionId: "gen_1",
      status: "generating",
      spec,
      files: [],
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      validation: { cdkSynthPassed: false, typeCheckPassed: false, testsPassed: false, messages: [] },
      createdAt: now,
    });
    await table.put({
      PK: "WORKSPACE#ws_1#GENERATIONSESSION",
      SK: "SESSION#gen_1",
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      status: "generating",
      messages: [],
      generatedProjectId: "proj_gen_1",
      createdAt: now,
      updatedAt: now,
    });
  });

  function buildHandler() {
    return createMarkGenerationFailedHandler({
      generatedProjects: new GeneratedProjectRepository(table),
      sessions: new GenerationSessionRepository(table),
      eventBus: { send: eventSend } as unknown as EventBridgeClient,
      eventBusName: "test-bus",
    });
  }

  it("flips the project and session to a terminal failed status", async () => {
    const handler = buildHandler();

    await handler({
      generatedProjectId: "proj_gen_1",
      generationSessionId: "gen_1",
      workspaceId: "ws_1",
      workflowError: { Error: "States.Timeout", Cause: "boom" },
    });

    const project = await new GeneratedProjectRepository(table).get("ws_1", "proj_gen_1");
    expect(project?.status).toBe("failed");
    expect(project?.error?.message).toBe("States.Timeout");

    const session = await new GenerationSessionRepository(table).get("ws_1", "gen_1");
    expect(session?.status).toBe("generation-failed");

    expect(eventSend).toHaveBeenCalledTimes(1);
  });

  it("is a no-op for a project that's already terminal", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#GENERATEDPROJECT",
      SK: "GENPROJECT#proj_gen_1",
      id: "proj_gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      generationSessionId: "gen_1",
      status: "ready",
      spec,
      files: [],
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      validation: { cdkSynthPassed: false, typeCheckPassed: true, testsPassed: true, messages: [] },
      createdAt: now,
      completedAt: now,
    });

    const handler = buildHandler();
    await handler({ generatedProjectId: "proj_gen_1", generationSessionId: "gen_1", workspaceId: "ws_1" });

    expect(eventSend).not.toHaveBeenCalled();
  });
});
