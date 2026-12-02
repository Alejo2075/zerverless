import { describe, expect, it } from "vitest";

import { isInvitationExpired } from "../src/invitation.js";

import type { WorkspaceInvitation } from "../src/invitation.js";

const base: WorkspaceInvitation = {
  id: "inv_1",
  workspaceId: "ws_1",
  email: "person@example.com",
  role: "member",
  invitedBy: "user_1",
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "2026-01-15T00:00:00.000Z",
};

describe("isInvitationExpired", () => {
  it("is false before the expiry date", () => {
    expect(isInvitationExpired(base, new Date("2026-01-10T00:00:00.000Z"))).toBe(false);
  });

  it("is true after the expiry date", () => {
    expect(isInvitationExpired(base, new Date("2026-01-16T00:00:00.000Z"))).toBe(true);
  });
});
