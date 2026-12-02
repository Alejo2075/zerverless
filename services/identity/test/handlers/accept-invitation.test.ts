import type { WorkspaceInvitation } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createAcceptInvitationHandler } from "../../src/handlers/accept-invitation.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";


describe("createAcceptInvitationHandler", () => {
  let table: InMemoryTable;
  let memberships: MembershipRepository;
  let invitations: InvitationRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    memberships = new MembershipRepository(table);
    invitations = new InvitationRepository(table);
  });

  function buildHandler() {
    return createAcceptInvitationHandler({ memberships, invitations });
  }

  function pendingInvitation(overrides: Partial<WorkspaceInvitation> = {}): WorkspaceInvitation {
    const now = new Date();
    return {
      id: "inv_1",
      workspaceId: "ws_1",
      email: "person@example.com",
      role: "member",
      invitedBy: "owner",
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 86_400_000).toISOString(),
      ...overrides,
    };
  }

  it("creates the membership and marks the invitation accepted", async () => {
    await invitations.create(pendingInvitation());

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "person@example.com",
      pathParameters: { workspaceId: "ws_1", invitationId: "inv_1" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);

    const membership = await memberships.get("ws_1", "user_2");
    expect(membership?.role).toBe("member");

    const invitation = await invitations.get("ws_1", "inv_1");
    expect(invitation?.status).toBe("accepted");
  });

  it("rejects when the signed-in email doesn't match the invitation", async () => {
    await invitations.create(pendingInvitation());

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "someone-else@example.com",
      pathParameters: { workspaceId: "ws_1", invitationId: "inv_1" },
    });

    await expect(handler(event)).rejects.toThrow(/different email/);
  });

  it("rejects an already-accepted invitation", async () => {
    await invitations.create(pendingInvitation({ status: "accepted" }));

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "person@example.com",
      pathParameters: { workspaceId: "ws_1", invitationId: "inv_1" },
    });

    await expect(handler(event)).rejects.toThrow(/already "accepted"/);
  });

  it("rejects and marks expired an invitation past its expiry date", async () => {
    await invitations.create(
      pendingInvitation({ expiresAt: new Date(Date.now() - 86_400_000).toISOString() }),
    );

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "person@example.com",
      pathParameters: { workspaceId: "ws_1", invitationId: "inv_1" },
    });

    await expect(handler(event)).rejects.toThrow(/expired/);
    const invitation = await invitations.get("ws_1", "inv_1");
    expect(invitation?.status).toBe("expired");
  });
});
