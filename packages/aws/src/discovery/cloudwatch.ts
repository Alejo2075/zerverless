import { CloudWatchLogsClient, DescribeLogGroupsCommand } from "@aws-sdk/client-cloudwatch-logs";
import type { RawCloudWatchResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

export async function collectCloudWatchResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawCloudWatchResource[]> {
  const client = new CloudWatchLogsClient({ region, credentials });
  const resources: RawCloudWatchResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(new DescribeLogGroupsCommand({ nextToken }));
    for (const group of page.logGroups ?? []) {
      if (!group.arn || !group.logGroupName) continue;
      resources.push({
        // DescribeLogGroups returns the ARN with a trailing ":*" — normalize it away.
        arn: group.arn.replace(/:\*$/, ""),
        logGroupName: group.logGroupName,
        region,
        accountId: group.arn.split(":")[4] ?? "",
        tags: {},
        retentionInDays: group.retentionInDays,
      });
    }
    nextToken = page.nextToken;
  } while (nextToken);

  return resources;
}
