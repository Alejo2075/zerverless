import { InMemoryTable, makeMembership, makeUser } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createListMembersHandler } from "../../src/handlers/list-members.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { UserRepository } from "../../src/repositories/user-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createListMembersHandler", () => {
  it("lists every member with their email and role, including a viewer", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const users = new UserRepository(table);

    await users.ensure(makeUser({ id: "owner", email: "owner@example.com" }));
    await users.ensure(makeUser({ id: "auditor", email: "auditor@example.com" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "auditor", role: "viewer" }));

    const handler = createListMembersHandler({ memberships, users });
    const event = makeAuthenticatedEvent({
      userId: "auditor",
      email: "auditor@example.com",
      pathParameters: { workspaceId: "ws_1" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body as string) as { members: { role: string }[] };
    expect(body.members).toHaveLength(2);
    expect(body.members.map((m) => m.role).sort()).toEqual(["owner", "viewer"]);
  });
});
