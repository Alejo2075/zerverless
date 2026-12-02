import type { ApplicationSpec, GeneratedProject } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createGetGeneratedProjectHandler } from "../../src/handlers/get-generated-project.js";
import { GeneratedProjectRepository } from "../../src/repositories/generated-project-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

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

describe("get-generated-project handler", () => {
  let table: InMemoryTable;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });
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
      files: [{ path: "bin/app.ts", sizeBytes: 10 }],
      s3Bucket: "bucket",
      s3Prefix: "generated/ws_1/proj_gen_1/",
      validation: { cdkSynthPassed: false, typeCheckPassed: true, testsPassed: true, messages: [] },
      createdAt: now,
      completedAt: now,
    });
  });

  function buildHandler() {
    return createGetGeneratedProjectHandler({
      memberships: new MembershipReader(table),
      generatedProjects: new GeneratedProjectRepository(table),
    });
  }

  it("returns the generated project", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "proj_gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { generatedProject: GeneratedProject };
    expect(body.generatedProject.id).toBe("proj_gen_1");
  });

  it("404s for an unknown project", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", generatedProjectId: "missing" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(404);
  });
});
