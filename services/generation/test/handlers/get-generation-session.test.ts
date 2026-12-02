import type { GenerationSession } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createGetGenerationSessionHandler } from "../../src/handlers/get-generation-session.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

describe("get-generation-session handler", () => {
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
  });

  function buildHandler() {
    return createGetGenerationSessionHandler({
      memberships: new MembershipReader(table),
      sessions: new GenerationSessionRepository(table),
    });
  }

  it("returns the session", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { session: GenerationSession };
    expect(body.session.id).toBe("gen_1");
  });

  it("404s for a session that doesn't exist", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_missing" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(404);
  });
});
