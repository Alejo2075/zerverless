import type { SFNClient } from "@aws-sdk/client-sfn";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStartInvestigationHandler } from "../../src/handlers/start-investigation.js";
import { InvestigationRepository } from "../../src/repositories/investigation-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const now = new Date().toISOString();

describe("start-investigation handler", () => {
  let table: InMemoryTable;
  let sfnSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    sfnSend = vi.fn().mockResolvedValue({});
    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "member",
      invitedBy: null,
      joinedAt: now,
    });
  });

  it("creates a collecting Investigation and starts the workflow", async () => {
    const handler = createStartInvestigationHandler({
      memberships: new MembershipReader(table),
      investigations: new InvestigationRepository(table),
      sfn: { send: sfnSend } as unknown as SFNClient,
      stateMachineArn: "arn:aws:states:eu-west-1:111111111111:stateMachine:test-investigation-workflow",
    });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "prod", question: "Why did checkout fail?" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { investigation: { status: string; question: string } };
    expect(body.investigation.status).toBe("collecting");
    expect(body.investigation.question).toBe("Why did checkout fail?");
    expect(sfnSend).toHaveBeenCalledTimes(1);
  });
});
