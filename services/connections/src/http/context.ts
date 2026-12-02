import { assertWorkspaceRole } from "@zerverless/auth";
import type { WorkspaceRole } from "@zerverless/domain";
import { BadRequestError, getAuthContext } from "@zerverless/http";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import type { MembershipReader } from "../repositories/membership-reader.js";

export interface CallerContext {
  userId: string;
  email: string;
  workspaceId: string;
  role: WorkspaceRole;
}

/**
 * Resolves the caller and enforces the workspace boundary in one place.
 *
 * Tenant isolation is checked in application code on every request
 * (docs/architecture.md — Data Isolation): membership is read from the table
 * rather than trusted from the path, so a valid token for workspace A cannot
 * reach workspace B by editing the URL.
 */
export async function requireWorkspaceContext(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
  memberships: MembershipReader,
  minimumRole: WorkspaceRole,
): Promise<CallerContext> {
  const auth = getAuthContext(event);
  const workspaceId = event.pathParameters?.workspaceId;
  if (!workspaceId) {
    throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
  }

  const membership = await memberships.get(workspaceId, auth.userId);
  assertWorkspaceRole(membership, minimumRole);

  return {
    userId: auth.userId,
    email: auth.email,
    workspaceId,
    // assertWorkspaceRole throws when membership is missing, so it is defined here.
    role: (membership as { role: WorkspaceRole }).role,
  };
}

export function requirePathParameter(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
  name: string,
): string {
  const value = event.pathParameters?.[name];
  if (!value) {
    throw new BadRequestError(
      `MISSING_${name.toUpperCase()}`,
      `${name} path parameter is required.`,
    );
  }
  return value;
}
