import { InMemoryTable, makeWorkspace } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { WorkspaceRepository } from "../../src/repositories/workspace-repository.js";

describe("WorkspaceRepository", () => {
  let table: InMemoryTable;
  let workspaces: WorkspaceRepository;

  beforeEach(() => {
    table = new InMemoryTable();
    workspaces = new WorkspaceRepository(table);
  });

  it("round-trips a workspace through create and get", async () => {
    const workspace = makeWorkspace({ id: "ws_1", slug: "acme" });
    await workspaces.create(workspace);
    expect(await workspaces.get("ws_1")).toEqual(workspace);
  });

  it("finds a workspace by slug via the GSI1 lookup", async () => {
    const workspace = makeWorkspace({ id: "ws_1", slug: "acme" });
    await workspaces.create(workspace);
    expect(await workspaces.findBySlug("acme")).toEqual(workspace);
  });

  it("returns undefined for a slug that is not taken", async () => {
    expect(await workspaces.findBySlug("nobody-has-this")).toBeUndefined();
  });
});
