import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createRemoveMemberHandler } from "../../src/handlers/remove-member.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createRemoveMemberHandler", () => {
  it("lets a member remove themself", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2", role: "member" }));

    const handler = createRemoveMemberHandler({ memberships });
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", userId: "user_2" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(await memberships.get("ws_1", "user_2")).toBeUndefined();
  });

  it("refuses to remove the sole owner", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));

    const handler = createRemoveMemberHandler({ memberships });
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1", userId: "owner" },
    });

    await expect(handler(event)).rejects.toThrow(/at least one Owner/);
  });

  it("rejects a non-admin trying to remove someone else", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2", role: "member" }));

    const handler = createRemoveMemberHandler({ memberships });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", userId: "user_2" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "admin" role/);
  });
});
