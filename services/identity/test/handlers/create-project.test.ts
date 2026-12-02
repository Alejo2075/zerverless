import { InMemoryTable, makeMembership } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createCreateProjectHandler } from "../../src/handlers/create-project.js";
import { EnvironmentRepository } from "../../src/repositories/environment-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { ProjectRepository } from "../../src/repositories/project-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createCreateProjectHandler", () => {
  it("creates a project and both the dev and prod environments in one call", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "admin" }),
    );

    const environments = new EnvironmentRepository(table);
    const handler = createCreateProjectHandler({
      memberships,
      projects: new ProjectRepository(table),
      environments,
    });

    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { name: "My App" },
    });

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body as string) as {
      id: string;
      environments: { name: string; status: string }[];
    };
    expect(body.environments.map((e) => e.name).sort()).toEqual(["dev", "prod"]);
    expect(body.environments.every((e) => e.status === "unconfigured")).toBe(true);

    const stored = await environments.listForProject("ws_1", body.id);
    expect(stored).toHaveLength(2);
  });

  it("rejects project creation from a member without admin rights", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }),
    );

    const handler = createCreateProjectHandler({
      memberships,
      projects: new ProjectRepository(table),
      environments: new EnvironmentRepository(table),
    });

    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { name: "My App" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "admin" role/);
  });
});
