import type { WorkspaceRole } from "./membership.js";

/**
 * An invitation always exists, even when it resolves immediately (the
 * invitee already has a Zerverless account) — this keeps one audit trail
 * for "who invited whom, when, at what role" regardless of timing, and
 * gives the invites list something to show for both cases.
 */
export type WorkspaceInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  invitedBy: string;
  status: WorkspaceInvitationStatus;
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string;
}

/** Pending invitations are only ever valid for this long — an old, unaccepted invite shouldn't work forever. */
export const INVITATION_EXPIRY_DAYS = 14;

export function isInvitationExpired(invitation: WorkspaceInvitation, now: Date = new Date()): boolean {
  return now.getTime() > new Date(invitation.expiresAt).getTime();
}
