import { randomUUID } from "node:crypto";

import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import type { GeneratedProject } from "@zerverless/domain";
import { ConflictError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { GenerationSessionRepository } from "../repositories/generation-session-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  sessions: GenerationSessionRepository;
  generatedProjects: GeneratedProjectRepository;
  sfn: SFNClient;
  stateMachineArn: string;
}

export function createStartGenerationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const sessionId = requirePathParameter(event, "sessionId");

    const session = await deps.sessions.get(caller.workspaceId, sessionId);
    if (!session) {
      throw new NotFoundError(`Generation session "${sessionId}" was not found.`);
    }
    if (!session.currentSpec?.ready) {
      throw new ConflictError(
        "SPEC_NOT_READY",
        "Keep chatting until the assistant marks the design ready before generating.",
      );
    }

    const generatedProject: GeneratedProject = {
      id: `proj_gen_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      projectId: session.projectId,
      environmentName: session.environmentName,
      generationSessionId: session.id,
      status: "generating",
      spec: session.currentSpec,
      files: [],
      s3Bucket: "",
      s3Prefix: "",
      validation: { cdkSynthPassed: false, typeCheckPassed: false, testsPassed: false, messages: [] },
      createdAt: new Date().toISOString(),
    };
    await deps.generatedProjects.create(generatedProject);

    session.status = "generating";
    session.generatedProjectId = generatedProject.id;
    session.updatedAt = new Date().toISOString();
    await deps.sessions.save(session);

    await deps.sfn.send(
      new StartExecutionCommand({
        stateMachineArn: deps.stateMachineArn,
        name: generatedProject.id,
        input: JSON.stringify({
          generatedProjectId: generatedProject.id,
          generationSessionId: session.id,
          workspaceId: caller.workspaceId,
          projectId: session.projectId,
          environmentName: session.environmentName,
          spec: session.currentSpec,
        }),
      }),
    );

    return jsonResponse(202, { generatedProject });
  };
}

const env = loadGenerationServiceEnv();
if (!env.GENERATION_WORKFLOW_ARN) {
  throw new Error("GENERATION_WORKFLOW_ARN must be set for the start-generation handler.");
}
const { logger } = createTelemetry("generation-start-generation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createStartGenerationHandler({
    memberships: new MembershipReader(table),
    sessions: new GenerationSessionRepository(table),
    generatedProjects: new GeneratedProjectRepository(table),
    sfn: new SFNClient({}),
    stateMachineArn: env.GENERATION_WORKFLOW_ARN,
  }),
);
