import { InMemoryTable, makeMembership, makeWorkspace } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createListWorkspacesHandler } from "../../src/handlers/list-workspaces.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { WorkspaceRepository } from "../../src/repositories/workspace-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createListWorkspacesHandler", () => {
  it("returns only the workspaces the caller belongs to, with their role", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);

    const mine = makeWorkspace({ id: "ws_mine", name: "Mine" });
    const notMine = makeWorkspace({ id: "ws_not_mine", name: "Not Mine" });
    await workspaces.create(mine);
    await workspaces.create(notMine);
    await memberships.create(
      makeMembership({ workspaceId: "ws_mine", userId: "user_1", role: "admin" }),
    );
    await memberships.create(
      makeMembership({ workspaceId: "ws_not_mine", userId: "user_2", role: "owner" }),
    );

    const handler = createListWorkspacesHandler({ memberships, workspaces });
    const event = makeAuthenticatedEvent({ userId: "user_1", email: "a@example.com" });

    const result = await handler(event);
    const body = JSON.parse(result.body as string) as {
      workspaces: { id: string; role: string }[];
    };

    expect(body.workspaces).toHaveLength(1);
    expect(body.workspaces[0]).toMatchObject({ id: "ws_mine", role: "admin" });
  });
});
