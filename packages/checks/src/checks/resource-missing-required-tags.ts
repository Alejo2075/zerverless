import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

const REQUIRED_TAG_KEYS = ["Environment", "Owner"];

/**
 * Security check: resources without basic ownership/environment tags are
 * harder to correctly scope during an incident response or access review —
 * "who owns this, is it production" are the first two questions any
 * security review needs answered, and untagged resources force someone to
 * answer them manually every time.
 */
export const resourceMissingRequiredTagsCheck: Check = {
  definition: {
    id: "resource-missing-required-tags",
    version: "1.0.0",
    category: "security",
    title: "Resource is missing required tags",
    description: `Flags resources missing one or more of: ${REQUIRED_TAG_KEYS.join(", ")} — required for fast, correct scoping during an incident or access review.`,
    supportedResourceTypes: ["*"],
    requiredData: ["resource-config:tags"],
    supportsCorrection: false,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      const missing = REQUIRED_TAG_KEYS.filter((key) => !(key in resource.tags));
      if (missing.length === 0) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "security",
          severity: "info",
          confidence: "high",
          evidence: [{ kind: "config", summary: `${resource.name} is missing tag(s): ${missing.join(", ")}.` }],
          impact: "Untagged resources slow down incident response and access reviews, which need to quickly answer 'who owns this' and 'is it production.'",
          explanation: `${resource.name} is missing: ${missing.join(", ")}.`,
          recommendation: `Add the missing tag(s) (${missing.join(", ")}) to this resource.`,
          relatedResources: [resource.arn],
          checkId: "resource-missing-required-tags",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
