import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import type { MonitoringConfig } from "@zerverless/domain";
import { BadRequestError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";

import { requireWorkspaceContext } from "../http/context.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { MonitoringConfigRepository } from "../repositories/monitoring-repository.js";

const bodySchema = z.object({
  projectId: z.string(),
  environmentName: z.enum(["dev", "prod"]),
  enabled: z.boolean(),
  scheduleExpression: z.string().min(1),
  creditBudgetPerRun: z.number().nonnegative(),
  creditBudgetPerMonth: z.number().nonnegative(),
  categories: z.array(
    z.enum(["cost", "security", "reliability", "performance", "scalability", "observability"]),
  ),
});

interface Deps {
  memberships: MembershipReader;
  configs: MonitoringConfigRepository;
}

/** Enable/configure Operate's continuous monitoring agent — the credit budget here is the only thing standing between "on" and unbounded Bedrock spend (ADR 032). */
export function createPutMonitoringConfigHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "admin");
    const parsed = bodySchema.safeParse(JSON.parse(event.body ?? "{}"));
    if (!parsed.success) throw new BadRequestError("INVALID_BODY", "Invalid monitoring configuration.");

    const config: MonitoringConfig = {
      workspaceId: caller.workspaceId,
      projectId: parsed.data.projectId,
      environmentName: parsed.data.environmentName,
      enabled: parsed.data.enabled,
      scheduleExpression: parsed.data.scheduleExpression,
      creditBudgetPerRun: parsed.data.creditBudgetPerRun,
      creditBudgetPerMonth: parsed.data.creditBudgetPerMonth,
      categories: parsed.data.categories,
      updatedAt: new Date().toISOString(),
    };
    await deps.configs.save(config);

    return jsonResponse(200, { config });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-put-monitoring-config");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createPutMonitoringConfigHandler({
    memberships: new MembershipReader(table),
    configs: new MonitoringConfigRepository(table),
  }),
);
