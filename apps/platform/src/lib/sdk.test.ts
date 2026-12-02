import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth/session", () => ({
  getIdToken: vi.fn(),
}));

describe("identityClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("wires env.apiBaseUrl and auth/session's getIdToken into the SDK client", async () => {
    const { getIdToken } = await import("../auth/session");
    vi.mocked(getIdToken).mockReturnValue("a-real-id-token");
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ workspaces: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const { identityClient } = await import("./sdk");
    await identityClient.listWorkspaces();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test.example.com/workspaces",
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: "Bearer a-real-id-token",
        }) as unknown,
      }),
    );
  });
});
