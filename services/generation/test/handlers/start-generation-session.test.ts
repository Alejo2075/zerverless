import type { GenerationSession } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createStartGenerationSessionHandler } from "../../src/handlers/start-generation-session.js";
import { EnvironmentReader } from "../../src/repositories/environment-reader.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

describe("start-generation-session handler", () => {
  let table: InMemoryTable;

  beforeEach(async () => {
    table = new InMemoryTable();

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: new Date().toISOString(),
    });
    await table.put({
      PK: "WORKSPACE#ws_1#ENVIRONMENT",
      SK: "PROJECT#proj_1#ENV#dev",
      projectId: "proj_1",
      workspaceId: "ws_1",
      name: "dev",
      status: "unconfigured",
      createdAt: new Date().toISOString(),
    });
  });

  function buildHandler() {
    return createStartGenerationSessionHandler({
      memberships: new MembershipReader(table),
      environments: new EnvironmentReader(table),
      sessions: new GenerationSessionRepository(table),
    });
  }

  it("creates a chatting session with no messages yet", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "dev" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body as string) as { session: GenerationSession };
    expect(body.session.status).toBe("chatting");
    expect(body.session.messages).toHaveLength(0);
    expect(body.session.projectId).toBe("proj_1");
  });

  it("rejects when the environment does not exist", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "prod" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(400);
  });
});
