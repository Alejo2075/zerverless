import { InMemoryTable, makeEnvironment, makeMembership, makeProject } from "@zerverless/testing";
import { describe, expect, it } from "vitest";

import { createGetProjectHandler } from "../../src/handlers/get-project.js";
import { EnvironmentRepository } from "../../src/repositories/environment-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { ProjectRepository } from "../../src/repositories/project-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

describe("createGetProjectHandler", () => {
  it("returns the project with its environments for a member of the workspace", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    const projects = new ProjectRepository(table);
    const environments = new EnvironmentRepository(table);

    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }),
    );
    const project = makeProject({ id: "proj_1", workspaceId: "ws_1" });
    await projects.create(project);
    await environments.create(
      makeEnvironment({ workspaceId: "ws_1", projectId: "proj_1", name: "dev" }),
    );
    await environments.create(
      makeEnvironment({ workspaceId: "ws_1", projectId: "proj_1", name: "prod" }),
    );

    const handler = createGetProjectHandler({ memberships, projects, environments });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", projectId: "proj_1" },
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body as string) as { id: string; environments: unknown[] };
    expect(body.id).toBe("proj_1");
    expect(body.environments).toHaveLength(2);
  });

  it("returns 404 for a project that does not exist", async () => {
    const table = new InMemoryTable();
    const memberships = new MembershipRepository(table);
    await memberships.create(
      makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "member" }),
    );

    const handler = createGetProjectHandler({
      memberships,
      projects: new ProjectRepository(table),
      environments: new EnvironmentRepository(table),
    });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", projectId: "missing" },
    });

    await expect(handler(event)).rejects.toThrow("Project not found.");
  });

  it("denies a caller with no membership in the workspace", async () => {
    const table = new InMemoryTable();
    const handler = createGetProjectHandler({
      memberships: new MembershipRepository(table),
      projects: new ProjectRepository(table),
      environments: new EnvironmentRepository(table),
    });
    const event = makeAuthenticatedEvent({
      userId: "outsider",
      email: "outsider@example.com",
      pathParameters: { workspaceId: "ws_1", projectId: "proj_1" },
    });

    await expect(handler(event)).rejects.toThrow(/lacks the "viewer" role/);
  });
});
