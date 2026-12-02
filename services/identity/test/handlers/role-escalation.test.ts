import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCreateInvitationHandler } from "../../src/handlers/create-invitation.js";
import { createRemoveMemberHandler } from "../../src/handlers/remove-member.js";
import { createUpdateMemberRoleHandler } from "../../src/handlers/update-member-role.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { UserRepository } from "../../src/repositories/user-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

/** An Admin must never be able to gain or take away the Owner role. */
describe("role escalation guards", () => {
  let table: InMemoryTable;
  let memberships: MembershipRepository;
  let users: UserRepository;

  beforeEach(async () => {
    table = new InMemoryTable();
    memberships = new MembershipRepository(table);
    users = new UserRepository(table);
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }),
    );
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "owner_2", role: "owner" }),
    );
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "admin", role: "admin" }),
    );
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "member", role: "member" }),
    );
  });

  const as = (userId: string, pathParameters: Record<string, string>, body?: unknown) =>
    makeAuthenticatedEvent({ userId, email: `${userId}@example.com`, pathParameters, body });

  it("stops an Admin from promoting themselves to Owner", async () => {
    const handler = createUpdateMemberRoleHandler({ memberships, users });
    await expect(
      handler(as("admin", { workspaceId: "ws_1", userId: "admin" }, { role: "owner" })),
    ).rejects.toThrow(/Only an Owner/);
    expect((await memberships.get("ws_1", "admin"))?.role).toBe("admin");
  });

  it("stops an Admin from demoting an Owner", async () => {
    const handler = createUpdateMemberRoleHandler({ memberships, users });
    await expect(
      handler(as("admin", { workspaceId: "ws_1", userId: "owner" }, { role: "member" })),
    ).rejects.toThrow(/Only an Owner/);
  });

  it("still lets an Admin change a member's role", async () => {
    const handler = createUpdateMemberRoleHandler({ memberships, users });
    const result = await handler(
      as("admin", { workspaceId: "ws_1", userId: "member" }, { role: "viewer" }),
    );
    expect(result.statusCode).toBe(200);
  });

  it("lets an Owner grant the Owner role", async () => {
    const handler = createUpdateMemberRoleHandler({ memberships, users });
    const result = await handler(
      as("owner", { workspaceId: "ws_1", userId: "admin" }, { role: "owner" }),
    );
    expect(result.statusCode).toBe(200);
  });

  it("stops an Admin from removing an Owner", async () => {
    const handler = createRemoveMemberHandler({ memberships });
    await expect(handler(as("admin", { workspaceId: "ws_1", userId: "owner_2" }))).rejects.toThrow(
      /Only an Owner/,
    );
    expect(await memberships.get("ws_1", "owner_2")).toBeDefined();
  });

  it("stops an Admin from inviting someone as Owner", async () => {
    const handler = createCreateInvitationHandler({
      memberships,
      users,
      invitations: new InvitationRepository(table),
      ses: { send: vi.fn() } as unknown as SESv2Client,
      fromAddress: "",
      platformUrl: "https://app.example.com",
    });
    await expect(
      handler(as("admin", { workspaceId: "ws_1" }, { email: "friend@example.com", role: "owner" })),
    ).rejects.toThrow(/Only an Owner/);
  });
});
