import {
  ListSubscriptionsByTopicCommand,
  ListTopicsCommand,
  SNSClient,
} from "@aws-sdk/client-sns";
import type { RawSnsResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

export async function collectSnsResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawSnsResource[]> {
  const client = new SNSClient({ region, credentials });
  const resources: RawSnsResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(new ListTopicsCommand({ NextToken: nextToken }));
    for (const topic of page.Topics ?? []) {
      if (!topic.TopicArn) continue;
      const subscriptions = await client.send(
        new ListSubscriptionsByTopicCommand({ TopicArn: topic.TopicArn }),
      );
      const subscriptionArns = (subscriptions.Subscriptions ?? [])
        .map((s) => s.SubscriptionArn)
        .filter((arn): arn is string => Boolean(arn) && arn !== "PendingConfirmation");
      const subscribedEndpointArns = (subscriptions.Subscriptions ?? [])
        .filter((s) => s.Protocol === "lambda" || s.Protocol === "sqs")
        .map((s) => s.Endpoint)
        .filter((arn): arn is string => Boolean(arn));

      resources.push({
        arn: topic.TopicArn,
        topicName: topic.TopicArn.split(":").pop() ?? topic.TopicArn,
        region,
        accountId: topic.TopicArn.split(":")[4] ?? "",
        tags: {},
        subscriptionArns,
        subscribedEndpointArns,
      });
    }
    nextToken = page.NextToken;
  } while (nextToken);

  return resources;
}
