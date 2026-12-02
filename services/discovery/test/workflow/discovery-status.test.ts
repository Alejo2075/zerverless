import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { DiscoveryRepository } from "../../src/repositories/discovery-repository.js";
import { advanceDiscovery } from "../../src/workflow/discovery-status.js";

describe("advanceDiscovery", () => {
  let table: InMemoryTable;
  let discoveries: DiscoveryRepository;

  beforeEach(async () => {
    table = new InMemoryTable();
    discoveries = new DiscoveryRepository(table);
    await discoveries.create({
      id: "disc_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      awsConnectionId: "conn_1",
      status: "requested",
      startedAt: new Date().toISOString(),
    });
  });

  it("advances to the next pipeline stage and persists it", async () => {
    const updated = await advanceDiscovery(discoveries, "ws_1", "disc_1", "assuming-role");
    expect(updated.status).toBe("assuming-role");

    const stored = await discoveries.get("ws_1", "disc_1");
    expect(stored?.status).toBe("assuming-role");
  });

  it("rejects skipping a pipeline stage", async () => {
    await expect(advanceDiscovery(discoveries, "ws_1", "disc_1", "storing")).rejects.toThrow();
  });

  it("throws when the discovery does not exist", async () => {
    await expect(
      advanceDiscovery(discoveries, "ws_1", "missing", "assuming-role"),
    ).rejects.toThrow(/was not found/);
  });
});
