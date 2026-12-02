import { DomainError } from "./errors.js";

/**
 * "viewer" was added for read-only stakeholders — compliance/security
 * reviewers, auditors, a client's own staff — who need to see a workspace's
 * architecture, findings, and Change Plans without ever being able to
 * change anything. It ranks below "member" everywhere in this codebase
 * that gates on `hasAtLeastRole(role, "member")` for a write action, so
 * every such check already excludes viewers with no per-callsite change —
 * only handlers that should also allow read-only access need updating to
 * gate on `"viewer"` instead.
 */
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

export interface Membership {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  invitedBy: string | null;
  joinedAt: string;
}

const ROLE_RANK: Record<WorkspaceRole, number> = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3,
};

/** True when `role` grants at least the privileges of `minimum`. */
export function hasAtLeastRole(role: WorkspaceRole, minimum: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

/** Owner and Admin manage projects, connections, and approval permissions. */
export function canManageMembers(role: WorkspaceRole): boolean {
  return hasAtLeastRole(role, "admin");
}

/** Owner and Admin create projects; Member uses projects within granted permissions. */
export function canCreateProject(role: WorkspaceRole): boolean {
  return hasAtLeastRole(role, "admin");
}

/** Everything short of Viewer can trigger a build, deploy, or other write action. */
export function canModifyResources(role: WorkspaceRole): boolean {
  return hasAtLeastRole(role, "member");
}

/**
 * A workspace must always retain at least one Owner. Call before demoting or
 * removing a member whose current role is "owner".
 */
export function assertNotLastOwner(memberships: readonly Membership[], userId: string): void {
  const owners = memberships.filter((m) => m.role === "owner");
  const isSoleOwner = owners.length === 1 && owners[0]?.userId === userId;
  if (isSoleOwner) {
    throw new DomainError("A workspace must have at least one Owner.", "WORKSPACE_REQUIRES_OWNER");
  }
}

/**
 * Who may grant, change, or remove a role. Admins manage admins, members,
 * and viewers; only an Owner may grant the Owner role or change or remove
 * an existing Owner. Without this, an Admin could promote themselves to
 * Owner (and then delete the workspace) or demote the real Owners.
 *
 * - `actorRole`: the caller's role.
 * - `targetCurrentRole`: the member's current role (undefined for an invitation).
 * - `newRole`: the role being granted (undefined for a removal).
 */
export function assertCanManageRole(
  actorRole: WorkspaceRole,
  targetCurrentRole: WorkspaceRole | undefined,
  newRole: WorkspaceRole | undefined,
): void {
  if (!canManageMembers(actorRole)) {
    throw new DomainError("Only Owners and Admins can manage members.", "INSUFFICIENT_ROLE");
  }
  const touchesOwner = targetCurrentRole === "owner" || newRole === "owner";
  if (touchesOwner && actorRole !== "owner") {
    throw new DomainError(
      "Only an Owner can grant, change, or remove the Owner role.",
      "OWNER_ROLE_REQUIRED",
    );
  }
}
