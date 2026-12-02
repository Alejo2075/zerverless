import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import { InMemoryTable } from "@zerverless/testing";
import { describe, expect, it, vi } from "vitest";

import { createCreateWorkspaceHandler } from "../../src/handlers/create-workspace.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { WorkspaceRepository } from "../../src/repositories/workspace-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

function fakeEventBridgeClient(): { client: EventBridgeClient; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn().mockResolvedValue({});
  return { client: { send } as unknown as EventBridgeClient, send };
}

describe("createCreateWorkspaceHandler", () => {
  it("creates a workspace, an owner membership, and publishes WorkspaceCreated", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const { client: events, send } = fakeEventBridgeClient();
    const handler = createCreateWorkspaceHandler({
      workspaces: new WorkspaceRepository(table),
      memberships,
      events,
      eventBusName: "test-bus",
    });

    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      body: { name: "Acme Corp", type: "shared" },
    });

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body as string) as {
      id: string;
      name: string;
      slug: string;
      ownerId: string;
    };
    expect(body.name).toBe("Acme Corp");
    expect(body.slug).toBe("acme-corp");
    expect(body.ownerId).toBe("user_1");

    const membership = await memberships.get(body.id, "user_1");
    expect(membership?.role).toBe("owner");
    expect(send).toHaveBeenCalledOnce();
  });

  it("disambiguates a duplicate slug with a random suffix instead of failing", async () => {
    const table = new InMemoryTable();
    const workspaces = new WorkspaceRepository(table);
    await workspaces.create({
      id: "ws_existing",
      name: "Acme Corp",
      slug: "acme-corp",
      type: "shared",
      ownerId: "user_0",
      createdAt: new Date().toISOString(),
    });

    const handler = createCreateWorkspaceHandler({
      workspaces,
      memberships: new MembershipRepository(table),
      events: fakeEventBridgeClient().client,
      eventBusName: "test-bus",
    });

    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      body: { name: "Acme Corp", type: "shared" },
    });

    const result = await handler(event);
    const body = JSON.parse(result.body as string) as { slug: string };
    expect(body.slug).not.toBe("acme-corp");
    expect(body.slug.startsWith("acme-corp-")).toBe(true);
  });
});
