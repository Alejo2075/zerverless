import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import { updateWorkspaceRequestSchema } from "@zerverless/contracts";
import type { UpdateWorkspaceResponse } from "@zerverless/contracts";
import { BadRequestError, getAuthContext, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { WorkspaceRepository } from "../repositories/workspace-repository.js";

interface Deps {
  memberships: MembershipRepository;
  workspaces: WorkspaceRepository;
}

/** Renames a workspace. Slug is never touched — it's an internal detail, not
 * a name-derived identifier that needs to stay in sync, so existing links
 * and the workspace's own id keep working across a rename. */
export function createUpdateWorkspaceHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const workspace = await deps.workspaces.get(workspaceId);
    if (!workspace) throw new NotFoundError("Workspace not found.");

    const body = updateWorkspaceRequestSchema.parse(JSON.parse(event.body ?? "{}"));
    const updated = { ...workspace, name: body.name };
    await deps.workspaces.save(updated);

    const response: UpdateWorkspaceResponse = { workspace: updated };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-update-workspace");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createUpdateWorkspaceHandler({
    memberships: new MembershipRepository(table),
    workspaces: new WorkspaceRepository(table),
  }),
);
