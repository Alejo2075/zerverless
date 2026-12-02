import { randomUUID } from "node:crypto";

import { createDocumentClient, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { startGenerationSessionRequestSchema } from "@zerverless/contracts";
import type { GenerationSession } from "@zerverless/domain";
import { BadRequestError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  environments: EnvironmentReader;
  sessions: GenerationSessionRepository;
}

export function createStartGenerationSessionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const body = startGenerationSessionRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const environment = await deps.environments.get(
      caller.workspaceId,
      body.projectId,
      body.environmentName,
    );
    if (!environment) {
      throw new BadRequestError(
        "ENVIRONMENT_NOT_FOUND",
        "This project has no such environment yet.",
      );
    }

    const now = new Date().toISOString();
    const session: GenerationSession = {
      id: `gen_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      projectId: body.projectId,
      environmentName: body.environmentName,
      status: "chatting",
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    await deps.sessions.create(session);

    return jsonResponse(201, { session });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-start-generation-session");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createStartGenerationSessionHandler({
    memberships: new MembershipReader(table),
    environments: new EnvironmentReader(table),
    sessions: new GenerationSessionRepository(table),
  }),
);
