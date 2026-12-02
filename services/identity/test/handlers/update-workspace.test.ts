import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createUpdateWorkspaceHandler } from "../../src/handlers/update-workspace.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { WorkspaceRepository } from "../../src/repositories/workspace-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createUpdateWorkspaceHandler", () => {
  it("renames a workspace without touching its slug", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await workspaces.create({
      id: "ws_1",
      name: "Acme Corp",
      slug: "acme-corp",
      type: "shared",
      ownerId: "owner",
      createdAt: new Date().toISOString(),
    });

    const handler = createUpdateWorkspaceHandler({ memberships, workspaces });
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { name: "Acme Corporation" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);

    const updated = await workspaces.get("ws_1");
    expect(updated?.name).toBe("Acme Corporation");
    expect(updated?.slug).toBe("acme-corp");
  });

  it("rejects a member without admin rights", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }));
    await workspaces.create({
      id: "ws_1",
      name: "Acme Corp",
      slug: "acme-corp",
      type: "shared",
      ownerId: "owner",
      createdAt: new Date().toISOString(),
    });

    const handler = createUpdateWorkspaceHandler({ memberships, workspaces });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { name: "New name" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "admin" role/);
  });
});
