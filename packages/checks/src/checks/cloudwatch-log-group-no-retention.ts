import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

/** Observability + cost check: log groups with no retention period keep every log entry forever, growing storage cost indefinitely. */
export const cloudwatchLogGroupNoRetentionCheck: Check = {
  definition: {
    id: "cloudwatch-log-group-no-retention",
    version: "1.0.0",
    category: "observability",
    title: "CloudWatch log group never expires",
    description:
      "Flags CloudWatch log groups with no retention period set — logs accumulate forever, growing storage cost with no corresponding operational benefit past a reasonable retention window.",
    supportedResourceTypes: ["cloudwatch:log-group"],
    requiredData: ["resource-config:cloudwatch"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "cloudwatch") continue;
      const retentionInDays = resource.configuration.retentionInDays;
      if (retentionInDays !== undefined && retentionInDays !== null) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "observability",
          severity: "low",
          confidence: "high",
          evidence: [{ kind: "config", summary: `${resource.name} has no retention period set (retains logs indefinitely).` }],
          impact: "Log storage cost grows without bound, with no corresponding operational benefit past a reasonable window.",
          explanation: `${resource.name} (CloudWatch log group) never expires log data.`,
          recommendation: "Set an explicit retention period (e.g. 30-90 days) appropriate for this workload's debugging and compliance needs.",
          relatedResources: [resource.arn],
          checkId: "cloudwatch-log-group-no-retention",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
