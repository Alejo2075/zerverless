import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { MembershipRepository } from "../../src/repositories/membership-repository.js";

describe("MembershipRepository", () => {
  let table: InMemoryTable;
  let memberships: MembershipRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    memberships = new MembershipRepository(table);
  });

  it("round-trips a membership through create and get", async () => {
    const membership = makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "owner" });
    await memberships.create(membership);
    expect(await memberships.get("ws_1", "user_1")).toEqual(membership);
  });

  it("lists every membership for a workspace", async () => {
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_1" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2" }));
    await memberships.create(makeMembership({ workspaceId: "ws_2", userId: "user_1" }));

    const forWorkspace1 = await memberships.listForWorkspace("ws_1");
    expect(forWorkspace1).toHaveLength(2);
  });

  it("lists every workspace a user belongs to via the reverse GSI1 lookup", async () => {
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_1" }));
    await memberships.create(makeMembership({ workspaceId: "ws_2", userId: "user_1" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2" }));

    const forUser1 = await memberships.listForUser("user_1");
    expect(forUser1.map((m) => m.workspaceId).sort()).toEqual(["ws_1", "ws_2"]);
  });
});
