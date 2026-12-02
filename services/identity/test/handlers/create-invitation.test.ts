import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { InMemoryTable, makeMembership, makeUser } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCreateInvitationHandler } from "../../src/handlers/create-invitation.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { UserRepository } from "../../src/repositories/user-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createCreateInvitationHandler", () => {
  let table: InMemoryTable;
  let memberships: MembershipRepository;
  let users: UserRepository;
  let invitations: InvitationRepository;
  let sesSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    memberships = new MembershipRepository(table);
    users = new UserRepository(table);
    invitations = new InvitationRepository(table);
    sesSend = vi.fn().mockResolvedValue({});
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
  });

  function buildHandler(fromAddress = "no-reply@test.com") {
    return createCreateInvitationHandler({
      memberships,
      users,
      invitations,
      ses: { send: sesSend } as unknown as SESv2Client,
      fromAddress,
      platformUrl: "https://app.test.com",
    });
  }

  it("grants membership immediately when the invitee already has an account, and skips the email", async () => {
    const invitee = makeUser({ id: "user_2", email: "invitee@example.com" });
    await users.ensure(invitee);

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { email: "invitee@example.com", role: "member" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body as string) as { membershipCreated: boolean; invitation: { status: string } };
    expect(body.membershipCreated).toBe(true);
    expect(body.invitation.status).toBe("accepted");

    const membership = await memberships.get("ws_1", "user_2");
    expect(membership).toMatchObject({ role: "member", invitedBy: "owner" });
    expect(sesSend).not.toHaveBeenCalled();
  });

  it("creates a pending invitation and emails the invitee when no account exists yet", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { email: "nobody@example.com", role: "member" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body as string) as { membershipCreated: boolean; invitation: { status: string } };
    expect(body.membershipCreated).toBe(false);
    expect(body.invitation.status).toBe("pending");
    expect(sesSend).toHaveBeenCalledTimes(1);
  });

  it("creates a pending invitation without emailing when no sender is configured", async () => {
    const handler = buildHandler("");
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { email: "nobody@example.com", role: "member" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body as string) as { invitation: { status: string } };
    expect(body.invitation.status).toBe("pending");
    expect(sesSend).not.toHaveBeenCalled();
  });

  it("rejects inviting someone who is already a member", async () => {
    const invitee = makeUser({ id: "user_2", email: "invitee@example.com" });
    await users.ensure(invitee);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2", role: "member" }));

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { email: "invitee@example.com", role: "member" },
    });

    await expect(handler(event)).rejects.toThrow(/already a member/);
  });

  it("rejects a caller who is only a member, not an admin or owner", async () => {
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }));

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { email: "invitee@example.com", role: "member" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "admin" role/);
  });
});
