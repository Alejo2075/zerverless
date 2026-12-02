import { apiGatewayUnauthenticatedRoutesCheck } from "./checks/api-gateway-unauthenticated-routes.js";
import { cloudwatchLogGroupNoRetentionCheck } from "./checks/cloudwatch-log-group-no-retention.js";
import { lambdaDeprecatedRuntimeCheck } from "./checks/lambda-deprecated-runtime.js";
import { lambdaLowMemoryColdStartCheck } from "./checks/lambda-low-memory-cold-start.js";
import { lambdaOverProvisionedMemoryCheck } from "./checks/lambda-over-provisioned-memory.js";
import { resourceMissingRequiredTagsCheck } from "./checks/resource-missing-required-tags.js";
import { sqsMissingDeadLetterQueueCheck } from "./checks/sqs-missing-dead-letter-queue.js";

import type { Check } from "./check.js";

/**
 * Single source of truth for every optimization check — imported by both
 * `run-optimization-scan.ts` and `MonitoringWorkflow` (services/insights),
 * so the two never duplicate or drift on which checks exist (docs/roadmap.md
 * Phase 9's initial categories: Cost, Security, Reliability, Performance,
 * Observability).
 */
export const ALL_CHECKS: readonly Check[] = [
  lambdaOverProvisionedMemoryCheck,
  lambdaLowMemoryColdStartCheck,
  sqsMissingDeadLetterQueueCheck,
  cloudwatchLogGroupNoRetentionCheck,
  resourceMissingRequiredTagsCheck,
  lambdaDeprecatedRuntimeCheck,
  apiGatewayUnauthenticatedRoutesCheck,
];
