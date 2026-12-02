import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { ListInvitationsResponse } from "@zerverless/contracts";
import { BadRequestError, getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";

interface Deps {
  memberships: MembershipRepository;
  invitations: InvitationRepository;
}

export function createListInvitationsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const invitations = await deps.invitations.listForWorkspace(workspaceId);
    invitations.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const response: ListInvitationsResponse = { invitations };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-list-invitations");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createListInvitationsHandler({
    memberships: new MembershipRepository(table),
    invitations: new InvitationRepository(table),
  }),
);
