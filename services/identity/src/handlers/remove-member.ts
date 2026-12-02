import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { RemoveMemberResponse } from "@zerverless/contracts";
import { assertCanManageRole, assertNotLastOwner, type WorkspaceRole } from "@zerverless/domain";
import { BadRequestError, getAuthContext, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";

interface Deps {
  memberships: MembershipRepository;
}

/** A member may always remove themself ("leave the workspace"); removing anyone else requires admin. Either way, the sole owner can never be removed. */
export function createRemoveMemberHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const targetUserId = event.pathParameters?.userId;
    if (!workspaceId || !targetUserId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId and userId path parameters are required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    if (targetUserId !== auth.userId) {
      assertWorkspaceRole(callerMembership, "admin");
    } else if (!callerMembership) {
      throw new BadRequestError("NOT_A_MEMBER", "You are not a member of this workspace.");
    }

    const target = await deps.memberships.get(workspaceId, targetUserId);
    if (!target) throw new NotFoundError(`"${targetUserId}" is not a member of this workspace.`);
    // Leaving the workspace yourself is always allowed (last-Owner rule below still applies).
    if (targetUserId !== auth.userId) {
      assertCanManageRole((callerMembership as { role: WorkspaceRole }).role, target.role, undefined);
    }

    const all = await deps.memberships.listForWorkspace(workspaceId);
    assertNotLastOwner(all, targetUserId);

    await deps.memberships.remove(workspaceId, targetUserId);

    const response: RemoveMemberResponse = { ok: true };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-remove-member");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createRemoveMemberHandler({
    memberships: new MembershipRepository(table),
  }),
);
