import {
  CloudFormationClient,
  DescribeStacksCommand,
  paginateListStackResources,
} from "@aws-sdk/client-cloudformation";

import type { AwsCredentials } from "../sts.js";

/**
 * Maps every CloudFormation-managed resource's physical ID to the stack that
 * owns it — the basis for grouping discovered resources by workload (one
 * CDK/CloudFormation stack is one independently deployable unit, ADR 002/008)
 * rather than by relationship-graph connectivity, which merges unrelated
 * services together whenever they happen to share infrastructure (e.g.
 * several backend services attached to one HttpApi).
 *
 * Uses `ListStackResources` — no drift detection, no polling, only the same
 * `cloudformation:ListStackResources`/`DescribeStacks` actions discovery
 * already has — so this works even for accounts/stacks where drift
 * detection itself is unavailable.
 */
export async function mapPhysicalResourcesToStacks(
  credentials: AwsCredentials,
  region: string,
): Promise<Map<string, string>> {
  const client = new CloudFormationClient({ region, credentials });
  const stacks = await client.send(new DescribeStacksCommand({}));
  const stackNames = (stacks.Stacks ?? [])
    .map((s) => s.StackName)
    .filter((name): name is string => Boolean(name) && name !== "CDKToolkit");

  const map = new Map<string, string>();
  const CONCURRENCY = 8;
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < stackNames.length) {
      const stackName = stackNames[cursor++]!;
      try {
        for await (const page of paginateListStackResources({ client }, { StackName: stackName })) {
          for (const resource of page.StackResourceSummaries ?? []) {
            if (resource.PhysicalResourceId) map.set(resource.PhysicalResourceId, stackName);
          }
        }
      } catch {
        continue;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  return map;
}
