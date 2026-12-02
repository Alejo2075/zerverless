import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import type { ApplicationSpec } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GeneratedProjectRepository } from "../../src/repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { createStoreGeneratedProjectHandler } from "../../src/workflow/store-generated-project.js";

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

describe("store-generated-project workflow step", () => {
  let table: InMemoryTable;
  let eventSend: ReturnType<typeof vi.fn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    eventSend = vi.fn().mockResolvedValue({});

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
    return createStoreGeneratedProjectHandler({
      generatedProjects: new GeneratedProjectRepository(table),
      sessions: new GenerationSessionRepository(table),
      eventBus: { send: eventSend } as unknown as EventBridgeClient,
      eventBusName: "test-bus",
    });
  }

  it("marks the project ready and the session generated when validation passed", async () => {
    const handler = buildHandler();

    const result = await handler({
      generatedProjectId: "proj_gen_1",
      generationSessionId: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      spec,
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      files: [{ path: "bin/app.ts", sizeBytes: 10 }],
      validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] },
    });

    expect(result.status).toBe("ready");

    const project = await new GeneratedProjectRepository(table).get("ws_1", "proj_gen_1");
    expect(project?.status).toBe("ready");

    const session = await new GenerationSessionRepository(table).get("ws_1", "gen_1");
    expect(session?.status).toBe("generated");

    expect(eventSend).toHaveBeenCalledTimes(1);
  });

  it("marks the project and session failed when validation failed", async () => {
    const handler = buildHandler();

    const result = await handler({
      generatedProjectId: "proj_gen_1",
      generationSessionId: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      spec,
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      files: [],
      validation: { cdkSynthPassed: false, typeCheckPassed: false, testsPassed: false, messages: ["bad"] },
    });

    expect(result.status).toBe("failed");

    const session = await new GenerationSessionRepository(table).get("ws_1", "gen_1");
    expect(session?.status).toBe("generation-failed");
  });

  it("marks the project failed when it typechecks and synthesizes but its tests fail", async () => {
    const handler = buildHandler();

    const result = await handler({
      generatedProjectId: "proj_gen_2",
      generationSessionId: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      spec,
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_2/",
      files: [],
      validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: false, messages: ["Tests failed"] },
    });

    expect(result.status).toBe("failed");
  });
});
