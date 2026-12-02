import { buildFinding } from "@zerverless/agent";
import type { Finding } from "@zerverless/domain";

import type { Check, CheckContext } from "../check.js";

/** Reliability check: SQS queues with no dead-letter queue silently lose messages that repeatedly fail processing. */
export const sqsMissingDeadLetterQueueCheck: Check = {
  definition: {
    id: "sqs-missing-dead-letter-queue",
    version: "1.0.0",
    category: "reliability",
    title: "SQS queue has no dead-letter queue",
    description:
      "Flags SQS queues without a configured dead-letter queue — messages that repeatedly fail processing are retried indefinitely or silently dropped, with no record for investigation.",
    supportedResourceTypes: ["sqs:queue"],
    requiredData: ["resource-config:sqs"],
    supportsCorrection: true,
  },
  detect(context: CheckContext): Finding[] {
    const findings: Finding[] = [];
    for (const resource of context.resources) {
      if (resource.service !== "sqs") continue;
      if (resource.configuration.hasDeadLetterQueue === true) continue;

      findings.push(
        buildFinding({
          workspaceId: context.workspaceId,
          projectId: context.projectId,
          environmentName: context.environmentName,
          source: "optimize",
          type: "opportunity",
          category: "reliability",
          severity: "medium",
          confidence: "high",
          evidence: [{ kind: "config", summary: `${resource.name} has no dead-letter queue configured.` }],
          impact: "Messages that repeatedly fail processing have no durable record — failures are invisible until a customer notices.",
          explanation: `${resource.name} (SQS queue) has no dead-letter queue attached.`,
          recommendation: "Add a dead-letter queue with a maxReceiveCount redrive policy so repeatedly-failing messages are captured for investigation.",
          relatedResources: [resource.arn],
          checkId: "sqs-missing-dead-letter-queue",
          checkVersion: "1.0.0",
        }),
      );
    }
    return findings;
  },
};
