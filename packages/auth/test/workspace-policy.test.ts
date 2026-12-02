import type { Membership } from "@zerverless/domain";
import { describe, expect, it } from "vitest";

import { assertWorkspaceRole, requireWorkspaceRole } from "../src/workspace-policy.js";

const membership: Membership = {
  workspaceId: "ws_1",
  userId: "user_1",
  role: "member",
  invitedBy: "user_owner",
  joinedAt: "2026-01-01T00:00:00.000Z",
};

describe("requireWorkspaceRole", () => {
  it("denies when the caller has no membership", () => {
    expect(requireWorkspaceRole(undefined, "member")).toEqual({
      allowed: false,
      reason: "NOT_A_MEMBER",
    });
  });

  it("denies when the caller's role is below the minimum", () => {
    expect(requireWorkspaceRole(membership, "admin")).toEqual({
      allowed: false,
      reason: "INSUFFICIENT_ROLE",
    });
  });

  it("allows when the caller meets the minimum role", () => {
    expect(requireWorkspaceRole(membership, "member")).toEqual({ allowed: true });
  });
});

describe("assertWorkspaceRole", () => {
  it("throws AuthorizationError when denied", () => {
    expect(() => assertWorkspaceRole(undefined, "member")).toThrow(/lacks the "member" role/);
  });

  it("does not throw when allowed", () => {
    expect(() => assertWorkspaceRole(membership, "member")).not.toThrow();
  });
});
