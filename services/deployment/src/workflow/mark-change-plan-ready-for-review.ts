import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { assertChangePlanTransition } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import { ChangePlanRepository } from "../repositories/change-plan-repository.js";

import type { StoreChangePlanValidationResultOutput } from "./store-change-plan-validation-result.js";

export type MarkChangePlanReadyForReviewOutput = { changePlanId: string; status: "ready-for-review" };

export function createMarkChangePlanReadyForReviewHandler(deps: { changePlans: ChangePlanRepository }) {
  return async (
    input: StoreChangePlanValidationResultOutput,
  ): Promise<MarkChangePlanReadyForReviewOutput> => {
    const plan = await deps.changePlans.get(input.workspaceId, input.changePlanId);
    if (!plan) throw new Error(`Change Plan "${input.changePlanId}" was not found.`);

    assertChangePlanTransition(plan.status, "ready-for-review");
    await deps.changePlans.save({
      ...plan,
      status: "ready-for-review",
      validation: input.validation,
      updatedAt: new Date().toISOString(),
    });

    return { changePlanId: input.changePlanId, status: "ready-for-review" };
  };
}

const env = loadDeploymentServiceEnv();
createTelemetry("deployment-mark-change-plan-ready-for-review");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createMarkChangePlanReadyForReviewHandler({
  changePlans: new ChangePlanRepository(table),
});
