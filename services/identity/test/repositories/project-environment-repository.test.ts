import { InMemoryTable, makeEnvironment, makeProject } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { EnvironmentRepository } from "../../src/repositories/environment-repository.js";
import { ProjectRepository } from "../../src/repositories/project-repository.js";

describe("ProjectRepository", () => {
  let table: InMemoryTable;
  let projects: ProjectRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    projects = new ProjectRepository(table);
  });

  it("round-trips a project through create and get", async () => {
    const project = makeProject({ id: "proj_1", workspaceId: "ws_1" });
    await projects.create(project);
    expect(await projects.get("ws_1", "proj_1")).toEqual(project);
  });

  it("lists every project for a workspace, scoped to that workspace only", async () => {
    await projects.create(makeProject({ id: "proj_1", workspaceId: "ws_1" }));
    await projects.create(makeProject({ id: "proj_2", workspaceId: "ws_1" }));
    await projects.create(makeProject({ id: "proj_3", workspaceId: "ws_2" }));

    expect(await projects.listForWorkspace("ws_1")).toHaveLength(2);
  });
});

describe("EnvironmentRepository", () => {
  let table: InMemoryTable;
  let environments: EnvironmentRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    environments = new EnvironmentRepository(table);
  });

  it("lists only the environments for the requested project", async () => {
    await environments.create(
      makeEnvironment({ workspaceId: "ws_1", projectId: "proj_1", name: "dev" }),
    );
    await environments.create(
      makeEnvironment({ workspaceId: "ws_1", projectId: "proj_1", name: "prod" }),
    );
    await environments.create(
      makeEnvironment({ workspaceId: "ws_1", projectId: "proj_2", name: "dev" }),
    );

    const forProject1 = await environments.listForProject("ws_1", "proj_1");
    expect(forProject1.map((e) => e.name).sort()).toEqual(["dev", "prod"]);
  });
});
