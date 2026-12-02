import { randomUUID } from "node:crypto";

import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import type { Investigation } from "@zerverless/domain";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";

import { requireWorkspaceContext } from "../http/context.js";
import { InvestigationRepository } from "../repositories/investigation-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

const bodySchema = z.object({
  projectId: z.string(),
  environmentName: z.enum(["dev", "prod"]),
  question: z.string().min(1).max(2000),
});

interface Deps {
  memberships: MembershipReader;
  investigations: InvestigationRepository;
  sfn: SFNClient;
  stateMachineArn: string;
}

/** Operate's ad-hoc "explain this" entry point (docs/product.md) — strictly read-only, never touches customer write permissions. */
export function createStartInvestigationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const parsed = bodySchema.parse(JSON.parse(event.body ?? "{}"));

    const now = new Date().toISOString();
    const investigation: Investigation = {
      id: `inv_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      projectId: parsed.projectId,
      environmentName: parsed.environmentName,
      question: parsed.question,
      status: "collecting",
      facts: [],
      hypotheses: [],
      probableCauses: [],
      recommendedNextActions: [],
      findingIds: [],
      createdAt: now,
    };
    await deps.investigations.create(investigation);

    await deps.sfn.send(
      new StartExecutionCommand({
        stateMachineArn: deps.stateMachineArn,
        name: investigation.id,
        input: JSON.stringify({
          investigationId: investigation.id,
          workspaceId: caller.workspaceId,
          projectId: parsed.projectId,
          environmentName: parsed.environmentName,
          question: parsed.question,
        }),
      }),
    );

    return jsonResponse(202, { investigation });
  };
}

const env = loadInsightsServiceEnv();
if (!env.INVESTIGATION_WORKFLOW_ARN) {
  throw new Error("INVESTIGATION_WORKFLOW_ARN must be set for this handler.");
}
const { logger } = createTelemetry("insights-start-investigation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createStartInvestigationHandler({
    memberships: new MembershipReader(table),
    investigations: new InvestigationRepository(table),
    sfn: new SFNClient({}),
    stateMachineArn: env.INVESTIGATION_WORKFLOW_ARN,
  }),
);
