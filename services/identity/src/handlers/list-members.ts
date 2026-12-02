import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { ListMembersResponse, MemberResponse } from "@zerverless/contracts";
import { BadRequestError, getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { UserRepository } from "../repositories/user-repository.js";

interface Deps {
  memberships: MembershipRepository;
  users: UserRepository;
}

/** Any member (including "viewer") can see who else is in the workspace — this is a read, not a management action. */
export function createListMembersHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    if (!callerMembership) {
      throw new BadRequestError("NOT_A_MEMBER", "You are not a member of this workspace.");
    }

    const memberships = await deps.memberships.listForWorkspace(workspaceId);
    const members: MemberResponse[] = await Promise.all(
      memberships.map(async (membership) => {
        const user = await deps.users.get(membership.userId);
        return {
          userId: membership.userId,
          email: user?.email ?? "",
          displayName: user?.displayName ?? "",
          role: membership.role,
          joinedAt: membership.joinedAt,
        };
      }),
    );
    members.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));

    const response: ListMembersResponse = { members };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-list-members");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createListMembersHandler({
    memberships: new MembershipRepository(table),
    users: new UserRepository(table),
  }),
);
