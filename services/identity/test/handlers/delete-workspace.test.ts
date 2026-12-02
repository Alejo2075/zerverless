import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createDeleteWorkspaceHandler } from "../../src/handlers/delete-workspace.js";
import { InvitationRepository } from "../../src/repositories/invitation-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { ProjectRepository } from "../../src/repositories/project-repository.js";
import { WorkspaceRepository } from "../../src/repositories/workspace-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

async function seedWorkspace(workspaces: WorkspaceRepository): Promise<void> {
  await workspaces.create({
    id: "ws_1",
    name: "Acme Corp",
    slug: "acme-corp",
    type: "shared",
    ownerId: "owner",
    createdAt: new Date().toISOString(),
  });
}

describe("createDeleteWorkspaceHandler", () => {
  it("deletes an empty workspace along with its memberships and invitations", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);
    const projects = new ProjectRepository(table);
    const invitations = new InvitationRepository(table);

    await seedWorkspace(workspaces);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "user_2", role: "member" }));
    await invitations.create({
      id: "inv_1",
      workspaceId: "ws_1",
      email: "pending@example.com",
      role: "member",
      invitedBy: "owner",
      status: "pending",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const handler = createDeleteWorkspaceHandler({ memberships, workspaces, projects, invitations });
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);

    expect(await workspaces.get("ws_1")).toBeUndefined();
    expect(await memberships.get("ws_1", "owner")).toBeUndefined();
    expect(await memberships.get("ws_1", "user_2")).toBeUndefined();
    expect((await invitations.listForWorkspace("ws_1")).length).toBe(0);
  });

  it("refuses to delete a workspace that still has projects", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);
    const projects = new ProjectRepository(table);
    const invitations = new InvitationRepository(table);

    await seedWorkspace(workspaces);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await projects.create({
      id: "proj_1",
      workspaceId: "ws_1",
      name: "My App",
      slug: "my-app",
      createdAt: new Date().toISOString(),
    });

    const handler = createDeleteWorkspaceHandler({ memberships, workspaces, projects, invitations });
    const event = makeAuthenticatedEvent({
      userId: "owner",
      email: "owner@example.com",
      pathParameters: { workspaceId: "ws_1" },
    });

    await expect(handler(event)).rejects.toThrow(/Delete every project/);
    expect(await workspaces.get("ws_1")).toBeDefined();
  });

  it("rejects a non-owner", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const workspaces = new WorkspaceRepository(table);
    const projects = new ProjectRepository(table);
    const invitations = new InvitationRepository(table);

    await seedWorkspace(workspaces);
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "owner", role: "owner" }));
    await memberships.create(makeMembership({ workspaceId: "ws_1", userId: "admin_1", role: "admin" }));

    const handler = createDeleteWorkspaceHandler({ memberships, workspaces, projects, invitations });
    const event = makeAuthenticatedEvent({
      userId: "admin_1",
      email: "admin@example.com",
      pathParameters: { workspaceId: "ws_1" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "owner" role/);
  });
});
