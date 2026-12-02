import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { AcceptInvitationResponse } from "@zerverless/contracts";
import { isInvitationExpired } from "@zerverless/domain";
import { BadRequestError, ConflictError, ForbiddenError, getAuthContext, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";

interface Deps {
  memberships: MembershipRepository;
  invitations: InvitationRepository;
}

/**
 * The only requirement to accept is being signed in as the invited email —
 * no admin/owner role check, since accepting your own invitation isn't a
 * workspace-management action. This is also the endpoint the "accept
 * invitation" page calls after a returning (already-registered) user signs
 * in via an invite link — the PostConfirmation trigger only covers the
 * brand-new-signup path.
 */
export function createAcceptInvitationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const invitationId = event.pathParameters?.invitationId;
    if (!workspaceId || !invitationId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId and invitationId path parameters are required.");
    }

    const invitation = await deps.invitations.get(workspaceId, invitationId);
    if (!invitation) throw new NotFoundError(`Invitation "${invitationId}" was not found.`);
    if (invitation.email.toLowerCase() !== auth.email.toLowerCase()) {
      throw new ForbiddenError("WRONG_EMAIL", "This invitation was sent to a different email address.");
    }
    if (invitation.status !== "pending") {
      throw new ConflictError("INVITATION_NOT_PENDING", `This invitation is already "${invitation.status}".`);
    }
    if (isInvitationExpired(invitation)) {
      invitation.status = "expired";
      await deps.invitations.save(invitation);
      throw new ConflictError("INVITATION_EXPIRED", "This invitation has expired — ask for a new one.");
    }

    const joinedAt = new Date().toISOString();
    const existing = await deps.memberships.get(workspaceId, auth.userId);
    if (!existing) {
      await deps.memberships.create({
        workspaceId,
        userId: auth.userId,
        role: invitation.role,
        invitedBy: invitation.invitedBy,
        joinedAt,
      });
    }

    invitation.status = "accepted";
    invitation.acceptedAt = joinedAt;
    await deps.invitations.save(invitation);

    const response: AcceptInvitationResponse = {
      membership: {
        userId: auth.userId,
        email: auth.email,
        role: existing?.role ?? invitation.role,
        joinedAt: existing?.joinedAt ?? joinedAt,
      },
    };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-accept-invitation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createAcceptInvitationHandler({
    memberships: new MembershipRepository(table),
    invitations: new InvitationRepository(table),
  }),
);
