import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import { updateMemberRoleRequestSchema } from "@zerverless/contracts";
import type { UpdateMemberRoleResponse } from "@zerverless/contracts";
import { assertCanManageRole, assertNotLastOwner, type WorkspaceRole } from "@zerverless/domain";
import { BadRequestError, getAuthContext, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { UserRepository } from "../repositories/user-repository.js";

interface Deps {
  memberships: MembershipRepository;
  users: UserRepository;
}

export function createUpdateMemberRoleHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const targetUserId = event.pathParameters?.userId;
    if (!workspaceId || !targetUserId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId and userId path parameters are required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const target = await deps.memberships.get(workspaceId, targetUserId);
    if (!target) throw new NotFoundError(`"${targetUserId}" is not a member of this workspace.`);

    const body = updateMemberRoleRequestSchema.parse(JSON.parse(event.body ?? "{}"));
    assertCanManageRole((callerMembership as { role: WorkspaceRole }).role, target.role, body.role);

    if (target.role === "owner" && body.role !== "owner") {
      const all = await deps.memberships.listForWorkspace(workspaceId);
      assertNotLastOwner(all, targetUserId);
    }

    const updated = { ...target, role: body.role };
    await deps.memberships.save(updated);

    const user = await deps.users.get(targetUserId);
    const response: UpdateMemberRoleResponse = {
      membership: { userId: targetUserId, email: user?.email ?? "", role: updated.role, joinedAt: updated.joinedAt },
    };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-update-member-role");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createUpdateMemberRoleHandler({
    memberships: new MembershipRepository(table),
    users: new UserRepository(table),
  }),
);
