import { hasAtLeastRole } from "@zerverless/domain";
import type { Membership, WorkspaceRole } from "@zerverless/domain";

import { AuthorizationError } from "./errors.js";

export type AuthDecision = { allowed: true } | { allowed: false; reason: string };

/**
 * The shared domain policy every `services/identity` handler evaluates before
 * acting on a workspace-scoped resource (docs/architecture.md — Authorization
 * must be "shared domain policies rather than repeated inside individual API
 * handlers"). Project and Environment access reuse this same check in Phase 3:
 * neither has its own ACL yet, so workspace membership is the full boundary.
 */
export function requireWorkspaceRole(
  membership: Membership | undefined,
  minimum: WorkspaceRole,
): AuthDecision {
  if (!membership) {
    return { allowed: false, reason: "NOT_A_MEMBER" };
  }
  if (!hasAtLeastRole(membership.role, minimum)) {
    return { allowed: false, reason: "INSUFFICIENT_ROLE" };
  }
  return { allowed: true };
}

/** Throws `AuthorizationError` instead of returning a decision — for handlers
 * that want to fail fast rather than branch on the result. */
export function assertWorkspaceRole(
  membership: Membership | undefined,
  minimum: WorkspaceRole,
): void {
  const decision = requireWorkspaceRole(membership, minimum);
  if (!decision.allowed) {
    throw new AuthorizationError(
      `Caller lacks the "${minimum}" role required for this action.`,
      decision.reason,
    );
  }
}
