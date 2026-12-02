import { buildFinding } from "@zerverless/agent";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { createTelemetry } from "@zerverless/observability";

import { FindingRepository } from "../repositories/finding-repository.js";
import { InvestigationRepository } from "../repositories/investigation-repository.js";

import type { AnalyzeWithBedrockOutput } from "./analyze-with-bedrock.js";

export type ProduceFindingsOutput = { investigationId: string; status: "completed" };

/** Terminal step of InvestigationWorkflow: persists any proposed Finding, then marks the Investigation completed with its full analysis. */
export function createProduceFindingsHandler(deps: {
  findings: FindingRepository;
  investigations: InvestigationRepository;
}) {
  return async (input: AnalyzeWithBedrockOutput): Promise<ProduceFindingsOutput> => {
    const findingIds: string[] = [];

    if (input.analysis.finding) {
      const finding = buildFinding({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        environmentName: input.environmentName,
        source: "operate",
        type: "incident",
        category: input.analysis.finding.category,
        severity: input.analysis.finding.severity,
        confidence: input.analysis.finding.confidence,
        evidence: input.evidence,
        impact: input.analysis.finding.impact,
        explanation: input.analysis.finding.explanation,
        recommendation: input.analysis.finding.recommendation,
      });
      await deps.findings.create(finding);
      findingIds.push(finding.id);
    }

    const investigation = await deps.investigations.get(input.workspaceId, input.investigationId);
    if (investigation) {
      await deps.investigations.save({
        ...investigation,
        status: "completed",
        facts: input.analysis.facts,
        hypotheses: input.analysis.hypotheses,
        probableCauses: input.analysis.probableCauses,
        recommendedNextActions: input.analysis.recommendedNextActions,
        findingIds,
        completedAt: new Date().toISOString(),
      });
    }

    return { investigationId: input.investigationId, status: "completed" };
  };
}

const env = loadInsightsServiceEnv();
createTelemetry("insights-produce-findings");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createProduceFindingsHandler({
  findings: new FindingRepository(table),
  investigations: new InvestigationRepository(table),
});
