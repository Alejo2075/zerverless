import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { assertChangePlanTransition } from "@zerverless/domain";
import { BadRequestError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

const bodySchema = z.object({ reason: z.string().min(1).max(2000) });

interface Deps {
  memberships: MembershipReader;
  changePlans: ChangePlanRepository;
}

export function createRejectChangePlanHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const changePlanId = requirePathParameter(event, "changePlanId");

    const parsed = bodySchema.safeParse(JSON.parse(event.body ?? "{}"));
    if (!parsed.success) throw new BadRequestError("INVALID_BODY", "reason is required.");

    const plan = await deps.changePlans.get(caller.workspaceId, changePlanId);
    if (!plan) throw new NotFoundError(`Change Plan "${changePlanId}" was not found.`);

    assertChangePlanTransition(plan.status, "rejected");
    const updated = {
      ...plan,
      status: "rejected" as const,
      rejectedReason: parsed.data.reason,
      updatedAt: new Date().toISOString(),
    };
    await deps.changePlans.save(updated);

    return jsonResponse(200, { changePlan: updated });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-reject-change-plan");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createRejectChangePlanHandler({
    memberships: new MembershipReader(table),
    changePlans: new ChangePlanRepository(table),
  }),
);
