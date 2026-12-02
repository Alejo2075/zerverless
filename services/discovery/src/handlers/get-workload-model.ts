import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { WorkloadModelRepository } from "../repositories/workload-model-repository.js";

interface Deps {
  memberships: MembershipReader;
  workloadModels: WorkloadModelRepository;
}

export function createGetWorkloadModelHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const projectId = requirePathParameter(event, "projectId");
    const environmentName = requirePathParameter(event, "environmentName");

    const model = await deps.workloadModels.get(caller.workspaceId, projectId, environmentName);
    if (!model) {
      throw new NotFoundError(
        `No workload model yet for project "${projectId}", environment "${environmentName}" — run a discovery first.`,
      );
    }

    return jsonResponse(200, model);
  };
}

const env = loadDiscoveryServiceEnv();
const { logger } = createTelemetry("discovery-get-workload-model");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/discovery",
  logger,
  createGetWorkloadModelHandler({
    memberships: new MembershipReader(table),
    workloadModels: new WorkloadModelRepository(table),
  }),
);
