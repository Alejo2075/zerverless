import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

const MEMORY_FLOOR_MB = 128;

/** Performance check: Lambda functions at AWS's minimum memory, which also caps CPU allocation and can worsen cold starts. */
export const lambdaLowMemoryColdStartCheck: Check = {
  definition: {
    id: "lambda-low-memory-cold-start",
    version: "1.0.0",
    category: "performance",
    title: "Lambda function at minimum memory may have slow cold starts",
    description:
      "Flags Lambda functions at AWS's 128MB minimum — memory allocation also determines CPU share, so functions here can see disproportionately slow cold starts and execution times.",
    supportedResourceTypes: ["lambda:function"],
    requiredData: ["resource-config:lambda"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "lambda") continue;
      const memorySize = resource.configuration.memorySize;
      if (typeof memorySize !== "number" || memorySize > MEMORY_FLOOR_MB) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "performance",
          severity: "low",
          confidence: "low",
          evidence: [{ kind: "config", summary: `${resource.name} is configured with ${memorySize}MB of memory.` }],
          impact: "Low memory allocation caps CPU share, which can slow both cold starts and steady-state execution.",
          explanation: `${resource.name} is at the ${MEMORY_FLOOR_MB}MB minimum — worth confirming this isn't a latency-sensitive path.`,
          recommendation: "If this function is on a latency-sensitive path, try a modest memory increase and compare p95 duration.",
          relatedResources: [resource.arn],
          checkId: "lambda-low-memory-cold-start",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
