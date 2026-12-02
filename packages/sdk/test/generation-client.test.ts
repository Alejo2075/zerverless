import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createGenerationClient } from "../src/generation-client.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const session = {
  id: "gen_1",
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "dev",
  status: "chatting",
  messages: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("createGenerationClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts a generation session and returns the unwrapped record", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { session }));

    const client = createGenerationClient({ baseUrl: "https://api.test" });
    const result = await client.startGenerationSession("ws_1", {
      projectId: "proj_1",
      environmentName: "dev",
    });

    expect(result.id).toBe("gen_1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/generation-sessions",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("sends a chat message", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { session }));

    const client = createGenerationClient({ baseUrl: "https://api.test" });
    const result = await client.sendGenerationMessage("ws_1", "gen_1", { content: "Hello" });

    expect(result.id).toBe("gen_1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/generation-sessions/gen_1/messages",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ content: "Hello" }) }),
    );
  });

  it("requests a generated file with the path as a query parameter", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { downloadUrl: "https://s3.example/signed" }));

    const client = createGenerationClient({ baseUrl: "https://api.test" });
    const result = await client.getGeneratedFile("ws_1", "proj_gen_1", "src/handlers/create-order.ts");

    expect(result.downloadUrl).toBe("https://s3.example/signed");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/generated-projects/proj_gen_1/files?path=src%2Fhandlers%2Fcreate-order.ts",
      expect.objectContaining({ method: "GET" }),
    );
  });

});
