import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

const MEMORY_THRESHOLD_MB = 1024;

/** Cost check: Lambda functions provisioned well above what most workloads need, without evidence they use it. */
export const lambdaOverProvisionedMemoryCheck: Check = {
  definition: {
    id: "lambda-over-provisioned-memory",
    version: "1.0.0",
    category: "cost",
    title: "Lambda function may be over-provisioned",
    description: `Flags Lambda functions configured with ${MEMORY_THRESHOLD_MB}MB of memory or more — memory is Lambda's main cost/performance dial, and functions this large are worth confirming they actually need it.`,
    supportedResourceTypes: ["lambda:function"],
    requiredData: ["resource-config:lambda"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "lambda") continue;
      const memorySize = resource.configuration.memorySize;
      if (typeof memorySize !== "number" || memorySize < MEMORY_THRESHOLD_MB) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "cost",
          severity: "low",
          confidence: "medium",
          evidence: [
            { kind: "config", summary: `${resource.name} is configured with ${memorySize}MB of memory.` },
          ],
          impact: "Reducing unused memory lowers this function's per-invocation cost proportionally.",
          explanation: `${resource.name} is provisioned with ${memorySize}MB, at or above the ${MEMORY_THRESHOLD_MB}MB threshold this check flags for review.`,
          recommendation:
            "Review this function's actual memory/duration usage (CloudWatch metrics) and right-size its memory allocation if it isn't using what's provisioned.",
          relatedResources: [resource.arn],
          checkId: "lambda-over-provisioned-memory",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
