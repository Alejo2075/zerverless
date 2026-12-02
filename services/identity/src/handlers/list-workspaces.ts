import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { ListWorkspacesResponse, WorkspaceSummary } from "@zerverless/contracts";
import { getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { WorkspaceRepository } from "../repositories/workspace-repository.js";

interface Deps {
  memberships: MembershipRepository;
  workspaces: WorkspaceRepository;
}

export function createListWorkspacesHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const memberships = await deps.memberships.listForUser(auth.userId);

    const summaries: WorkspaceSummary[] = [];
    for (const membership of memberships) {
      const workspace = await deps.workspaces.get(membership.workspaceId);
      if (workspace) summaries.push({ ...workspace, role: membership.role });
    }

    const response: ListWorkspacesResponse = { workspaces: summaries };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-list-workspaces");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createListWorkspacesHandler({
    memberships: new MembershipRepository(table),
    workspaces: new WorkspaceRepository(table),
  }),
);
