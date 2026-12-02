import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { createTelemetry } from "@zerverless/observability";

import { InvestigationRepository } from "../repositories/investigation-repository.js";

export interface MarkInvestigationFailedInput {
  investigationId: string;
  workspaceId: string;
  workflowError?: { Error?: string; Cause?: string };
}

/** The Catch target wired to every state in InvestigationWorkflow (same ADR 018 pattern every other workflow in this repo uses). */
export function createMarkInvestigationFailedHandler(deps: { investigations: InvestigationRepository }) {
  return async (input: MarkInvestigationFailedInput): Promise<void> => {
    const investigation = await deps.investigations.get(input.workspaceId, input.investigationId);
    if (!investigation || investigation.status === "completed" || investigation.status === "failed") return;

    await deps.investigations.save({
      ...investigation,
      status: "failed",
      error: { reason: "workflow-error", message: input.workflowError?.Error ?? "Investigation failed." },
      completedAt: new Date().toISOString(),
    });
  };
}

const env = loadInsightsServiceEnv();
createTelemetry("insights-mark-investigation-failed");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createMarkInvestigationFailedHandler({
  investigations: new InvestigationRepository(table),
});
