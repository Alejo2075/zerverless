import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { DeleteWorkspaceResponse } from "@zerverless/contracts";
import {
  BadRequestError,
  ConflictError,
  getAuthContext,
  jsonResponse,
  NotFoundError,
  withErrorHandling,
} from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { InvitationRepository } from "../repositories/invitation-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";
import { ProjectRepository } from "../repositories/project-repository.js";
import { WorkspaceRepository } from "../repositories/workspace-repository.js";

interface Deps {
  memberships: MembershipRepository;
  workspaces: WorkspaceRepository;
  projects: ProjectRepository;
  invitations: InvitationRepository;
}

/**
 * Owner-only, and only once every project has been removed first — projects
 * are what actually own AWS connections' assignments, deployment history,
 * and Change Plans, so requiring an empty workspace avoids needing a
 * cross-service cascading delete (no such mechanism exists in this codebase
 * yet, and building one just for this is out of scope). Memberships and
 * pending invitations, which services/identity owns outright, are cleaned
 * up here directly.
 */
export function createDeleteWorkspaceHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_PATH_PARAMETER", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "owner");

    const workspace = await deps.workspaces.get(workspaceId);
    if (!workspace) throw new NotFoundError("Workspace not found.");

    const projects = await deps.projects.listForWorkspace(workspaceId);
    if (projects.length > 0) {
      throw new ConflictError(
        "WORKSPACE_HAS_PROJECTS",
        "Delete every project in this workspace before deleting the workspace itself.",
      );
    }

    const [memberships, invitations] = await Promise.all([
      deps.memberships.listForWorkspace(workspaceId),
      deps.invitations.listForWorkspace(workspaceId),
    ]);
    await Promise.all([
      ...memberships.map((membership) => deps.memberships.remove(workspaceId, membership.userId)),
      ...invitations.map((invitation) => deps.invitations.remove(workspaceId, invitation.id)),
    ]);
    await deps.workspaces.remove(workspaceId);

    const response: DeleteWorkspaceResponse = { ok: true };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-delete-workspace");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createDeleteWorkspaceHandler({
    memberships: new MembershipRepository(table),
    workspaces: new WorkspaceRepository(table),
    projects: new ProjectRepository(table),
    invitations: new InvitationRepository(table),
  }),
);
