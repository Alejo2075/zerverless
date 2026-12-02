import { createDocumentClient, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  sessions: GenerationSessionRepository;
}

export function createGetGenerationSessionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const sessionId = requirePathParameter(event, "sessionId");

    const session = await deps.sessions.get(caller.workspaceId, sessionId);
    if (!session) {
      throw new NotFoundError(`Generation session "${sessionId}" was not found.`);
    }

    return jsonResponse(200, { session });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-get-generation-session");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createGetGenerationSessionHandler({
    memberships: new MembershipReader(table),
    sessions: new GenerationSessionRepository(table),
  }),
);
