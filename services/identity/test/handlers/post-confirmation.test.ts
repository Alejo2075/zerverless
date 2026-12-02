import { InMemoryTable } from "@zerverless/testing";
import type { PostConfirmationTriggerEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";

import { createPostConfirmationHandler } from "../../src/handlers/post-confirmation.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { UserRepository } from "../../src/repositories/user-repository.js";

function baseEvent(userAttributes: Record<string, string>): PostConfirmationTriggerEvent {
  return {
    version: "1",
    region: "us-east-1",
    userPoolId: "pool",
    userName: "user",
    callerContext: { awsSdkVersion: "3", clientId: "client" },
    triggerSource: "PostConfirmation_ConfirmSignUp",
    request: { userAttributes, clientMetadata: undefined },
    response: {},
  };
}

function buildHandler(table: InMemoryTable) {
  return createPostConfirmationHandler({
    users: new UserRepository(table),
    memberships: new MembershipRepository(table),
    invitations: new InvitationRepository(table),
  });
}

describe("post-confirmation handler", () => {
  it("creates the domain User record from the confirmed Cognito attributes", async () => {
    const table = new InMemoryTable();
    const handler = buildHandler(table);

    await handler(baseEvent({ sub: "user-sub-1", email: "a@example.com", name: "Ada Lovelace" }));

    const user = await new UserRepository(table).get("user-sub-1");
    expect(user).toMatchObject({ email: "a@example.com", displayName: "Ada Lovelace" });
  });

  it("derives a display name from the email local-part when no name attribute is present", async () => {
    const table = new InMemoryTable();
    const handler = buildHandler(table);

    await handler(baseEvent({ sub: "user-sub-2", email: "grace@example.com" }));

    const user = await new UserRepository(table).get("user-sub-2");
    expect(user?.displayName).toBe("grace");
  });

  it("is idempotent across multiple confirmation events for the same user", async () => {
    const table = new InMemoryTable();
    const handler = buildHandler(table);
    const event = baseEvent({ sub: "user-sub-3", email: "a@example.com" });

    await handler(event);
    await expect(handler(event)).resolves.toBeDefined();
  });

  it("auto-accepts every pending invitation for the newly-confirmed email", async () => {
    const table = new InMemoryTable();
    const invitations = new InvitationRepository(table);
    const now = new Date();
    await invitations.create({
      id: "inv_1",
      workspaceId: "ws_1",
      email: "new-hire@example.com",
      role: "member",
      invitedBy: "owner",
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 86_400_000).toISOString(),
    });
    await invitations.create({
      id: "inv_2",
      workspaceId: "ws_2",
      email: "new-hire@example.com",
      role: "viewer",
      invitedBy: "admin_1",
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 86_400_000).toISOString(),
    });

    const handler = buildHandler(table);
    await handler(baseEvent({ sub: "user-sub-4", email: "new-hire@example.com" }));

    const memberships = new MembershipRepository(table);
    expect(await memberships.get("ws_1", "user-sub-4")).toMatchObject({ role: "member" });
    expect(await memberships.get("ws_2", "user-sub-4")).toMatchObject({ role: "viewer" });
    expect((await invitations.get("ws_1", "inv_1"))?.status).toBe("accepted");
    expect((await invitations.get("ws_2", "inv_2"))?.status).toBe("accepted");
  });

  it("leaves other emails' pending invitations untouched", async () => {
    const table = new InMemoryTable();
    const invitations = new InvitationRepository(table);
    const now = new Date();
    await invitations.create({
      id: "inv_1",
      workspaceId: "ws_1",
      email: "someone-else@example.com",
      role: "member",
      invitedBy: "owner",
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 86_400_000).toISOString(),
    });

    const handler = buildHandler(table);
    await handler(baseEvent({ sub: "user-sub-5", email: "unrelated@example.com" }));

    const memberships = new MembershipRepository(table);
    expect(await memberships.get("ws_1", "user-sub-5")).toBeUndefined();
    expect((await invitations.get("ws_1", "inv_1"))?.status).toBe("pending");
  });
});
