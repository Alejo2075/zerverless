import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";

import { requireWorkspaceContext } from "../http/context.js";
import { FindingRepository } from "../repositories/finding-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { WorkloadModelReader } from "../repositories/workload-model-reader.js";
import { runOptimizationScanCore } from "../workflow/run-optimization-scan-core.js";

const bodySchema = z.object({ projectId: z.string(), environmentName: z.enum(["dev", "prod"]) });

interface Deps {
  memberships: MembershipReader;
  workloadModels: WorkloadModelReader;
  findings: FindingRepository;
}

export function createRunOptimizationScanHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const parsed = bodySchema.safeParse(JSON.parse(event.body ?? "{}"));
    if (!parsed.success) throw new BadRequestError("INVALID_BODY", "projectId and environmentName are required.");

    const findings = await runOptimizationScanCore(
      { workloadModels: deps.workloadModels, findings: deps.findings },
      { workspaceId: caller.workspaceId, projectId: parsed.data.projectId, environmentName: parsed.data.environmentName },
    );

    return jsonResponse(200, { findings });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-run-optimization-scan");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createRunOptimizationScanHandler({
    memberships: new MembershipReader(table),
    workloadModels: new WorkloadModelReader(table),
    findings: new FindingRepository(table),
  }),
);
