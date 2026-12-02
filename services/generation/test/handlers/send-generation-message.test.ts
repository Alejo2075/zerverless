import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import type { GenerationSession } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSendGenerationMessageHandler } from "../../src/handlers/send-generation-message.js";
import { GenerationSessionRepository } from "../../src/repositories/generation-session-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const readySpec = {
  summary: "An API that stores orders in a table",
  features: [{ name: "Create order", description: "Stores a new order." }],
  resources: [
    { logicalName: "OrdersTable", service: "dynamodb", purpose: "Stores orders." },
    { logicalName: "CreateOrder", service: "lambda", purpose: "Handles creation." },
  ],
  relationships: [{ from: "CreateOrder", to: "OrdersTable", kind: "writes" }],
  estimatedAwsCostImpact: "Under $5/month.",
  estimatedUsage: "A few credits.",
  openQuestions: [],
  ready: true,
};

describe("send-generation-message handler", () => {
  let table: InMemoryTable;
  let bedrockSend: ReturnType<typeof vi.fn>;
  const now = new Date().toISOString();

  beforeEach(async () => {
    table = new InMemoryTable();
    bedrockSend = vi.fn();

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
    return createSendGenerationMessageHandler({
      memberships: new MembershipReader(table),
      sessions: new GenerationSessionRepository(table),
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
    });
  }

  it("appends both messages and updates the spec when the model invokes the tool", async () => {
    bedrockSend.mockResolvedValue({
      output: {
        message: {
          content: [
            { text: "Here's a design for an orders API." },
            { toolUse: { toolUseId: "t1", name: "propose_application_spec", input: readySpec } },
          ],
        },
      },
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
      body: { content: "I want an API that stores orders in a table." },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { session: GenerationSession };
    expect(body.session.messages).toHaveLength(2);
    expect(body.session.messages[0]?.role).toBe("user");
    expect(body.session.messages[1]?.role).toBe("assistant");
    expect(body.session.currentSpec?.ready).toBe(true);
    expect(body.session.status).toBe("spec-ready");
  });

  it("keeps the session chatting when the spec isn't ready yet", async () => {
    bedrockSend.mockResolvedValue({
      output: {
        message: {
          content: [
            { text: "What should the table be called?" },
            {
              toolUse: {
                toolUseId: "t1",
                name: "propose_application_spec",
                input: { ...readySpec, ready: false, openQuestions: ["What should the table be called?"] },
              },
            },
          ],
        },
      },
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
      body: { content: "I want an API that stores orders." },
    });

    const response = await run(handler, event);

    const body = JSON.parse(response.body as string) as { session: GenerationSession };
    expect(body.session.status).toBe("chatting");
    expect(body.session.currentSpec?.ready).toBe(false);
  });

  it("still appends messages when the model replies with text only", async () => {
    bedrockSend.mockResolvedValue({
      output: { message: { content: [{ text: "Tell me more about what you're building." }] } },
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_1" },
      body: { content: "Hi" },
    });

    const response = await run(handler, event);

    const body = JSON.parse(response.body as string) as { session: GenerationSession };
    expect(body.session.messages).toHaveLength(2);
    expect(body.session.currentSpec).toBeUndefined();
    expect(body.session.status).toBe("chatting");
  });

  it("404s for a session that doesn't exist", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", sessionId: "gen_missing" },
      body: { content: "Hi" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(404);
    expect(bedrockSend).not.toHaveBeenCalled();
  });
});
