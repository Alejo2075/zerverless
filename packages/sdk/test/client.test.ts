import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createIdentityClient } from "../src/client.js";
import { ApiError } from "../src/errors.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createIdentityClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the access token as a bearer header when one is available", async () => {
    const workspace = {
      id: "ws_1",
      name: "Acme",
      slug: "acme",
      type: "personal",
      ownerId: "user_1",
      createdAt: new Date().toISOString(),
    };
    fetchMock.mockResolvedValue(jsonResponse(201, workspace));

    const client = createIdentityClient({
      baseUrl: "https://api.test",
      getAccessToken: () => Promise.resolve("test-token"),
    });

    const result = await client.createWorkspace({ name: "Acme", type: "personal" });

    expect(result).toEqual(workspace);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: "Bearer test-token" }) as unknown,
      }),
    );
  });

  it("omits the authorization header when there is no access token", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { workspaces: [] }));

    const client = createIdentityClient({ baseUrl: "https://api.test" });
    await client.listWorkspaces();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("throws an ApiError parsed from the error response body on failure", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(403, { error: { code: "INSUFFICIENT_ROLE", message: "Nope" } }),
    );

    const client = createIdentityClient({
      baseUrl: "https://api.test",
      getAccessToken: () => Promise.resolve("token"),
    });

    await expect(client.listWorkspaces()).rejects.toMatchObject(
      new ApiError(403, "INSUFFICIENT_ROLE", "Nope"),
    );
  });

  it("creates an invitation and reports whether it resolved immediately", async () => {
    const invitation = {
      id: "inv_1",
      workspaceId: "ws_1",
      email: "person@example.com",
      role: "member",
      invitedBy: "user_1",
      status: "pending",
      createdAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
    };
    fetchMock.mockResolvedValue(jsonResponse(201, { invitation, membershipCreated: false }));

    const client = createIdentityClient({ baseUrl: "https://api.test" });
    const result = await client.createInvitation("ws_1", { email: "person@example.com", role: "member" });

    expect(result.membershipCreated).toBe(false);
    expect(result.invitation.status).toBe("pending");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/invitations",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("lists members with their role and displayName", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        members: [
          {
            userId: "user_1",
            email: "a@example.com",
            displayName: "A",
            role: "owner",
            joinedAt: new Date().toISOString(),
          },
        ],
      }),
    );

    const client = createIdentityClient({ baseUrl: "https://api.test" });
    const result = await client.listMembers("ws_1");

    expect(result.members).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/members",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("accepts an invitation and returns the resulting membership", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        membership: { userId: "user_2", email: "b@example.com", role: "member", joinedAt: new Date().toISOString() },
      }),
    );

    const client = createIdentityClient({ baseUrl: "https://api.test" });
    const result = await client.acceptInvitation("ws_1", "inv_1");

    expect(result.role).toBe("member");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/invitations/inv_1/accept",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
