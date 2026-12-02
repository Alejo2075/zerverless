import { createDocumentClient, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  generatedProjects: GeneratedProjectRepository;
}

export function createGetGeneratedProjectHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const generatedProjectId = requirePathParameter(event, "generatedProjectId");

    const generatedProject = await deps.generatedProjects.get(caller.workspaceId, generatedProjectId);
    if (!generatedProject) {
      throw new NotFoundError(`Generated project "${generatedProjectId}" was not found.`);
    }

    return jsonResponse(200, { generatedProject });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-get-generated-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createGetGeneratedProjectHandler({
    memberships: new MembershipReader(table),
    generatedProjects: new GeneratedProjectRepository(table),
  }),
);
