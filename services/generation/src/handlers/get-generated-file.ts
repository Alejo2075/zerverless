import { createDocumentClient, createS3Client, presignGetUrl, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  generatedProjects: GeneratedProjectRepository;
  s3: ReturnType<typeof createS3Client>;
}

/** Returns a short-lived presigned URL for one generated file — the browser fetches it directly. */
export function createGetGeneratedFileHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const generatedProjectId = requirePathParameter(event, "generatedProjectId");
    const path = event.queryStringParameters?.path;
    if (!path) {
      throw new BadRequestError("MISSING_PATH", "path query parameter is required.");
    }

    const generatedProject = await deps.generatedProjects.get(caller.workspaceId, generatedProjectId);
    if (!generatedProject) {
      throw new NotFoundError(`Generated project "${generatedProjectId}" was not found.`);
    }
    if (!generatedProject.files.some((file) => file.path === path)) {
      throw new NotFoundError(`"${path}" is not part of this generated project.`);
    }

    const downloadUrl = await presignGetUrl(
      deps.s3,
      generatedProject.s3Bucket,
      `${generatedProject.s3Prefix}${path}`,
    );

    return jsonResponse(200, { downloadUrl });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-get-generated-file");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createGetGeneratedFileHandler({
    memberships: new MembershipReader(table),
    generatedProjects: new GeneratedProjectRepository(table),
    s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
  }),
);
