import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { RevokeInvitationResponse } from "@zerverless/contracts";
import { BadRequestError, ConflictError, getAuthContext, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";

interface Deps {
  memberships: MembershipRepository;
  invitations: InvitationRepository;
}

export function createRevokeInvitationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const invitationId = event.pathParameters?.invitationId;
    if (!workspaceId || !invitationId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId and invitationId path parameters are required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const invitation = await deps.invitations.get(workspaceId, invitationId);
    if (!invitation) throw new NotFoundError(`Invitation "${invitationId}" was not found.`);
    if (invitation.status !== "pending") {
      throw new ConflictError("INVITATION_NOT_PENDING", `This invitation is already "${invitation.status}".`);
    }

    invitation.status = "revoked";
    await deps.invitations.save(invitation);

    const response: RevokeInvitationResponse = { invitation };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-revoke-invitation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createRevokeInvitationHandler({
    memberships: new MembershipRepository(table),
    invitations: new InvitationRepository(table),
  }),
);
