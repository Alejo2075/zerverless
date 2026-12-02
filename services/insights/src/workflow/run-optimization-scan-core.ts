import { ALL_CHECKS } from "@zerverless/checks";
import type { Finding, FindingCategory } from "@zerverless/domain";

import type { FindingRepository } from "../repositories/finding-repository.js";
import type { WorkloadModelReader } from "../repositories/workload-model-reader.js";

export interface RunOptimizationScanInput {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  /** Restricts the scan to these categories (continuous monitoring's per-config selection); omit to run every check. */
  categories?: FindingCategory[];
}

/**
 * The core of Optimize's scan (docs/roadmap.md Phase 9) — deterministic,
 * rule-based checks against the already-collected WorkloadModel (Discovery
 * output), no live AWS calls and no Bedrock call needed for detection
 * itself (docs/architecture.md: "Each check should define... Detection
 * logic" as code). Shared by the on-demand HTTP handler and the scheduled
 * monitoring poller so the two never diverge on what a "scan" does.
 */
export async function runOptimizationScanCore(
  deps: { workloadModels: WorkloadModelReader; findings: FindingRepository },
  input: RunOptimizationScanInput,
): Promise<Finding[]> {
  const workloadModel = await deps.workloadModels.get(input.workspaceId, input.projectId, input.environmentName);
  const resources = workloadModel?.resources ?? [];

  const checks = input.categories
    ? ALL_CHECKS.filter((check) => input.categories?.includes(check.definition.category))
    : ALL_CHECKS;

  const findings: Finding[] = [];
  for (const check of checks) {
    try {
      const checkFindings = check.detect({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        environmentName: input.environmentName,
        resources,
      });
      for (const finding of checkFindings) {
        await deps.findings.create(finding);
        findings.push(finding);
      }
    } catch {
      // One check's failure never fails the whole scan (mirrors CollectResources' isolation pattern).
      continue;
    }
  }

  return findings;
}
