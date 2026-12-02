import { describe, expect, it } from "vitest";

import {
  assertCanManageRole,
  assertNotLastOwner,
  canCreateProject,
  canManageMembers,
  canModifyResources,
  hasAtLeastRole,
  type Membership,
} from "../src/membership.js";

describe("hasAtLeastRole", () => {
  it("ranks owner above admin above member above viewer", () => {
    expect(hasAtLeastRole("owner", "admin")).toBe(true);
    expect(hasAtLeastRole("admin", "owner")).toBe(false);
    expect(hasAtLeastRole("member", "member")).toBe(true);
    expect(hasAtLeastRole("member", "viewer")).toBe(true);
    expect(hasAtLeastRole("viewer", "member")).toBe(false);
  });
});

describe("canManageMembers / canCreateProject", () => {
  it("allows owner and admin, denies member and viewer", () => {
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
    expect(canManageMembers("member")).toBe(false);
    expect(canManageMembers("viewer")).toBe(false);
    expect(canCreateProject("member")).toBe(false);
  });
});

describe("canModifyResources", () => {
  it("allows owner/admin/member, denies viewer", () => {
    expect(canModifyResources("owner")).toBe(true);
    expect(canModifyResources("admin")).toBe(true);
    expect(canModifyResources("member")).toBe(true);
    expect(canModifyResources("viewer")).toBe(false);
  });
});

describe("assertNotLastOwner", () => {
  const baseMembership: Membership = {
    workspaceId: "ws_1",
    userId: "user_1",
    role: "owner",
    invitedBy: null,
    joinedAt: "2026-01-01T00:00:00.000Z",
  };

  it("throws when demoting the sole owner", () => {
    expect(() => assertNotLastOwner([baseMembership], "user_1")).toThrow(
      /must have at least one Owner/,
    );
  });

  it("allows demoting one of several owners", () => {
    const memberships: Membership[] = [baseMembership, { ...baseMembership, userId: "user_2" }];
    expect(() => assertNotLastOwner(memberships, "user_1")).not.toThrow();
  });

  it("allows demoting a non-owner regardless of owner count", () => {
    const memberships: Membership[] = [
      baseMembership,
      { ...baseMembership, userId: "user_2", role: "member" },
    ];
    expect(() => assertNotLastOwner(memberships, "user_2")).not.toThrow();
  });
});

describe("assertCanManageRole", () => {
  it("lets Admins manage non-Owner roles only", () => {
    expect(() => assertCanManageRole("admin", "member", "admin")).not.toThrow();
    expect(() => assertCanManageRole("admin", undefined, "viewer")).not.toThrow();
    expect(() => assertCanManageRole("admin", "admin", "owner")).toThrow(/Only an Owner/);
    expect(() => assertCanManageRole("admin", "owner", undefined)).toThrow(/Only an Owner/);
    expect(() => assertCanManageRole("member", "viewer", "member")).toThrow(/Owners and Admins/);
    expect(() => assertCanManageRole("owner", "owner", "admin")).not.toThrow();
  });
});
