import { randomUUID } from "node:crypto";

import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import {
  createDocumentClient,
  createEventBridgeClient,
  publishEvent,
  Table,
} from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import {
  createWorkspaceRequestSchema,
  EVENT_SOURCE,
  WORKSPACE_CREATED_DETAIL_TYPE,
} from "@zerverless/contracts";
import type { WorkspaceResponse } from "@zerverless/contracts";
import { slugify } from "@zerverless/domain";
import { getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { WorkspaceRepository } from "../repositories/workspace-repository.js";

interface Deps {
  workspaces: WorkspaceRepository;
  memberships: MembershipRepository;
  events: EventBridgeClient;
  eventBusName: string;
}

/**
 * Slug collisions are resolved by appending a short random suffix rather than
 * rejecting the request — friendlier UX for the common case (two workspaces
 * named "Acme"), and the rare race between the lookup and the write is an
 * acceptable, low-stakes trade-off for a non-security-boundary uniqueness
 * check in Phase 3 (see docs/plans/phase-3-onboard.md).
 */
async function uniqueSlug(workspaces: WorkspaceRepository, name: string): Promise<string> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${randomUUID().slice(0, 4)}`;
    if (!(await workspaces.findBySlug(candidate))) return candidate;
  }
  throw new Error(`Could not generate a unique slug for "${name}".`);
}

export function createCreateWorkspaceHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const body = createWorkspaceRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const createdAt = new Date().toISOString();
    const workspace = {
      id: `ws_${randomUUID()}`,
      name: body.name,
      slug: await uniqueSlug(deps.workspaces, body.name),
      type: body.type,
      ownerId: auth.userId,
      createdAt,
    };
    await deps.workspaces.create(workspace);
    await deps.memberships.create({
      workspaceId: workspace.id,
      userId: auth.userId,
      role: "owner",
      invitedBy: null,
      joinedAt: createdAt,
    });

    // Integrations subscribe to this; services/identity stays unaware of them.
    await publishEvent(deps.events, {
      eventBusName: deps.eventBusName,
      source: EVENT_SOURCE,
      detailType: WORKSPACE_CREATED_DETAIL_TYPE,
      detail: {
        workspaceId: workspace.id,
        ownerId: workspace.ownerId,
        name: workspace.name,
        type: workspace.type,
        createdAt: workspace.createdAt,
      },
    });

    const response: WorkspaceResponse = workspace;
    return jsonResponse(201, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-create-workspace");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createCreateWorkspaceHandler({
    workspaces: new WorkspaceRepository(table),
    memberships: new MembershipRepository(table),
    events: createEventBridgeClient(),
    eventBusName: env.EVENT_BUS_NAME,
  }),
);
