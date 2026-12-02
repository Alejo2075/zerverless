import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { FindingRepository } from "../repositories/finding-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

const bodySchema = z.object({
  status: z.enum(["resolved", "dismissed"]),
  projectId: z.string(),
  environmentName: z.string(),
});

interface Deps {
  memberships: MembershipReader;
  findings: FindingRepository;
}

export function createUpdateFindingStatusHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const findingId = requirePathParameter(event, "findingId");
    const parsed = bodySchema.safeParse(JSON.parse(event.body ?? "{}"));
    if (!parsed.success) throw new BadRequestError("INVALID_BODY", "status, projectId, and environmentName are required.");

    const finding = await deps.findings.get(caller.workspaceId, parsed.data.projectId, parsed.data.environmentName, findingId);
    if (!finding) throw new NotFoundError(`Finding "${findingId}" was not found.`);

    const updated = { ...finding, status: parsed.data.status, updatedAt: new Date().toISOString() };
    await deps.findings.save(updated);

    return jsonResponse(200, { finding: updated });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-update-finding-status");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createUpdateFindingStatusHandler({
    memberships: new MembershipReader(table),
    findings: new FindingRepository(table),
  }),
);
