import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDiscoveryClient } from "../src/discovery-client.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const discovery = {
  id: "disc_1",
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "dev",
  status: "requested",
  startedAt: new Date().toISOString(),
};

describe("createDiscoveryClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts a discovery and returns the parsed record", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { discovery }));

    const client = createDiscoveryClient({ baseUrl: "https://api.test" });
    const result = await client.startDiscovery("ws_1", { projectId: "proj_1", environmentName: "dev" });

    expect(result.discovery.id).toBe("disc_1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/discoveries",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("lists drift findings for a project+environment", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { findings: [] }));

    const client = createDiscoveryClient({ baseUrl: "https://api.test" });
    const result = await client.listDriftFindings("ws_1", "proj_1", "dev");

    expect(result.findings).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/projects/proj_1/environments/dev/drift-findings",
      expect.objectContaining({ method: "GET" }),
    );
  });
});
