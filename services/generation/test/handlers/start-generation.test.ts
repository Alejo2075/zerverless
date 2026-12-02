import type { SFNClient } from "@aws-sdk/client-sfn";
import type { ApplicationSpec, GeneratedProject } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStartGenerationHandler } from "../../src/handlers/start-generation.js";
import { GeneratedProjectRepository } from "../../src/repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const readySpec: ApplicationSpec = {
  summary: "test",
  features: [],
  resources: [{ logicalName: "Fn", service: "lambda", purpose: "test" }],
  relationships: [],
  estimatedAwsCostImpact: "",
  estimatedUsage: "",
  openQuestions: [],
  ready: true,
};

describe("start-generation handler", () => {
  let table: InMemoryTable;
  let sfnSend: ReturnType<typeof vi.fn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    sfnSend = vi.fn().mockResolvedValue({});

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });
  });

  function buildHandler() {
    return createStartGenerationHandler({
      memberships: new MembershipReader(table),
      sessions: new GenerationSessionRepository(table),
      generatedProjects: new GeneratedProjectRepository(table),
      sfn: { send: sfnSend } as unknown as SFNClient,
      stateMachineArn: "arn:aws:states:eu-west-1:111111111111:stateMachine:test-generation-workflow",
    });
  }

  it("starts the workflow and returns a generating project once the spec is ready", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#GENERATIONSESSION",
      SK: "SESSION#gen_1",
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      status: "spec-ready",
      messages: [],
      currentSpec: readySpec,
      createdAt: now,
      updatedAt: now,
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { generatedProject: GeneratedProject };
    expect(body.generatedProject.status).toBe("generating");
    expect(sfnSend).toHaveBeenCalledTimes(1);

    const session = await new GenerationSessionRepository(table).get("ws_1", "gen_1");
    expect(session?.status).toBe("generating");
    expect(session?.generatedProjectId).toBe(body.generatedProject.id);
  });

  it("rejects when the spec isn't ready yet", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#GENERATIONSESSION",
      SK: "SESSION#gen_1",
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      status: "chatting",
      messages: [],
      createdAt: now,
      updatedAt: now,
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(409);
    expect(sfnSend).not.toHaveBeenCalled();
  });
});
