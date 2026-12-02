import {
  CloudFormationClient,
  DescribeStackDriftDetectionStatusCommand,
  DescribeStacksCommand,
  DetectStackDriftCommand,
  paginateDescribeStackResourceDrifts,
} from "@aws-sdk/client-cloudformation";

import type { AwsCredentials } from "../sts.js";

/**
 * Compares live AWS state against CloudFormation's own record of what it
 * last deployed — not against a Git repository (ADR 019). Uses
 * `DetectStackDrift`/`DescribeStackResourceDrifts` directly rather than
 * reimplementing resource-level diffing.
 */
export interface StackResourceDrift {
  stackName: string;
  logicalResourceId: string;
  physicalResourceId?: string;
  resourceType: string;
  driftStatus: "IN_SYNC" | "MODIFIED" | "DELETED" | "NOT_CHECKED";
  propertyDifferences: { propertyPath: string; expectedValue?: string; actualValue?: string }[];
}

const DRIFT_DETECTION_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 2_000;
/** Stacks are checked concurrently, capped so this doesn't turn into a CloudFormation-API throttling problem on an account with many stacks. */
const DRIFT_CONCURRENCY = 8;

export async function detectDriftForRegion(
  credentials: AwsCredentials,
  region: string,
): Promise<StackResourceDrift[]> {
  const client = new CloudFormationClient({ region, credentials });
  const stacks = await client.send(new DescribeStacksCommand({}));
  const stackNames = (stacks.Stacks ?? [])
    .map((s) => s.StackName)
    .filter((name): name is string => Boolean(name) && name !== "CDKToolkit");

  // One stack's drift check failing (a missing resource-type-specific IAM
  // permission — e.g. iam:GetRole for AWS::IAM::Role — throttling, or any
  // other per-stack error) must not abort discovery for every other stack
  // (ADR 018's "one failure shouldn't fail the whole run" principle applies
  // here too, not just to the per-service collectors). Checked concurrently
  // — sequential, per-stack polling doesn't fit this task's Lambda timeout
  // once an account has more than a handful of stacks.
  const results: StackResourceDrift[] = [];
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < stackNames.length) {
      const stackName = stackNames[cursor++]!;
      try {
        results.push(...(await detectDriftForStack(client, stackName)));
      } catch {
        continue;
      }
    }
  }
  await Promise.all(Array.from({ length: DRIFT_CONCURRENCY }, worker));

  return results;
}

async function detectDriftForStack(
  client: CloudFormationClient,
  stackName: string,
): Promise<StackResourceDrift[]> {
  const detection = await client.send(new DetectStackDriftCommand({ StackName: stackName }));
  if (!detection.StackDriftDetectionId) return [];

  await waitForDriftDetection(client, detection.StackDriftDetectionId);

  const results: StackResourceDrift[] = [];
  for await (const page of paginateDescribeStackResourceDrifts({ client }, { StackName: stackName })) {
    for (const drift of page.StackResourceDrifts ?? []) {
      if (!drift.LogicalResourceId || !drift.ResourceType || !drift.StackResourceDriftStatus) {
        continue;
      }
      if (drift.StackResourceDriftStatus === "IN_SYNC") continue;
      results.push({
        stackName,
        logicalResourceId: drift.LogicalResourceId,
        physicalResourceId: drift.PhysicalResourceId,
        resourceType: drift.ResourceType,
        driftStatus: drift.StackResourceDriftStatus as StackResourceDrift["driftStatus"],
        propertyDifferences: (drift.PropertyDifferences ?? []).map((diff) => ({
          propertyPath: diff.PropertyPath ?? "",
          expectedValue: diff.ExpectedValue,
          actualValue: diff.ActualValue,
        })),
      });
    }
  }
  return results;
}

async function waitForDriftDetection(
  client: CloudFormationClient,
  detectionId: string,
): Promise<void> {
  const deadline = Date.now() + DRIFT_DETECTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const status = await client.send(
      new DescribeStackDriftDetectionStatusCommand({ StackDriftDetectionId: detectionId }),
    );
    if (status.DetectionStatus === "DETECTION_COMPLETE") return;
    if (status.DetectionStatus === "DETECTION_FAILED") {
      throw new Error(status.DetectionStatusReason ?? "Stack drift detection failed");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Drift detection ${detectionId} did not complete within the timeout.`);
}
