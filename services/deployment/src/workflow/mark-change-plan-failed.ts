import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { createTelemetry } from "@zerverless/observability";

import { ChangePlanRepository } from "../repositories/change-plan-repository.js";

export interface MarkChangePlanFailedInput {
  changePlanId: string;
  workspaceId: string;
  workflowError?: { Error?: string; Cause?: string };
}

/** The Catch target wired to every state in ChangePlanValidationWorkflow — same role as generation's mark-generation-failed.ts (ADR 018 pattern). */
export function createMarkChangePlanFailedHandler(deps: { changePlans: ChangePlanRepository }) {
  return async (input: MarkChangePlanFailedInput): Promise<void> => {
    const plan = await deps.changePlans.get(input.workspaceId, input.changePlanId);
    if (!plan || plan.status === "failed" || plan.status === "ready-for-review") return;

    await deps.changePlans.save({
      ...plan,
      status: "failed",
      error: { reason: "workflow-error", message: input.workflowError?.Error ?? "Validation failed." },
      updatedAt: new Date().toISOString(),
    });
  };
}

const env = loadDeploymentServiceEnv();
createTelemetry("deployment-mark-change-plan-failed");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createMarkChangePlanFailedHandler({
  changePlans: new ChangePlanRepository(table),
});
