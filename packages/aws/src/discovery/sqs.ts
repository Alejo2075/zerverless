import {
  GetQueueAttributesCommand,
  ListQueuesCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import type { RawSqsResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

/**
 * `consumerLambdaArns` is left empty here: Lambda's `ListEventSourceMappings`
 * (in the `lambda` collector) is the source of truth for which queue feeds
 * which function, and duplicating that lookup per-queue would double the API
 * calls for the same edge. `relationships.ts` reads it from the Lambda side.
 */
export async function collectSqsResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawSqsResource[]> {
  const client = new SQSClient({ region, credentials });
  const resources: RawSqsResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(new ListQueuesCommand({ NextToken: nextToken }));
    for (const queueUrl of page.QueueUrls ?? []) {
      const attributes = await client.send(
        new GetQueueAttributesCommand({
          QueueUrl: queueUrl,
          AttributeNames: ["QueueArn", "RedrivePolicy"],
        }),
      );
      const arn = attributes.Attributes?.QueueArn;
      if (!arn) continue;

      let deadLetterTargetArn: string | undefined;
      const redrivePolicy = attributes.Attributes?.RedrivePolicy;
      if (redrivePolicy) {
        try {
          deadLetterTargetArn = (JSON.parse(redrivePolicy) as { deadLetterTargetArn?: string })
            .deadLetterTargetArn;
        } catch {
          deadLetterTargetArn = undefined;
        }
      }

      resources.push({
        arn,
        queueName: arn.split(":").pop() ?? queueUrl,
        region,
        accountId: arn.split(":")[4] ?? "",
        tags: {},
        consumerLambdaArns: [],
        deadLetterTargetArn,
      });
    }
    nextToken = page.NextToken;
  } while (nextToken);

  return resources;
}
