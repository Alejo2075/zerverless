import { ConditionalCheckFailedError, createDocumentClient, Table } from "@zerverless/aws";
import { loadPostConfirmationEnv } from "@zerverless/config";
import type { PostConfirmationTriggerEvent } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";
import { UserRepository } from "../repositories/user-repository.js";

interface Deps {
  users: UserRepository;
  memberships: MembershipRepository;
  invitations: InvitationRepository;
}

/**
 * The Cognito↔DynamoDB sync point: creates the domain User record the first
 * time a Cognito user confirms their email (ADR 011 — email/password is the
 * only sign-in method, so this is the sole path that creates a User record).
 *
 * Also the auto-accept half of the invitation flow: if this email had any
 * pending `WorkspaceInvitation`s waiting on a signup that just happened,
 * grant those memberships immediately — the "click the invite link → sign
 * up → land in the workspace" path never needs a separate accept step. An
 * invitee who already had an account instead accepts explicitly via
 * accept-invitation.ts (this trigger only fires on sign-up, not sign-in).
 */
export function createPostConfirmationHandler(deps: Deps) {
  return async (event: PostConfirmationTriggerEvent): Promise<PostConfirmationTriggerEvent> => {
    const { sub, email, name } = event.request.userAttributes;
    if (!sub || !email) return event;

    await deps.users.ensure({
      id: sub,
      email,
      displayName: name ?? email.split("@")[0] ?? email,
      createdAt: new Date().toISOString(),
    });

    const pending = await deps.invitations.findPendingByEmail(email);
    for (const invitation of pending) {
      const joinedAt = new Date().toISOString();
      try {
        await deps.memberships.create({
          workspaceId: invitation.workspaceId,
          userId: sub,
          role: invitation.role,
          invitedBy: invitation.invitedBy,
          joinedAt,
        });
      } catch (error) {
        if (!(error instanceof ConditionalCheckFailedError)) throw error;
      }
      await deps.invitations.save({ ...invitation, status: "accepted", acceptedAt: joinedAt });
    }

    return event;
  };
}

const env = loadPostConfirmationEnv();
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createPostConfirmationHandler({
  users: new UserRepository(table),
  memberships: new MembershipRepository(table),
  invitations: new InvitationRepository(table),
});
