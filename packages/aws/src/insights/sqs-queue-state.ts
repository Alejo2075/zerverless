import { GetQueueAttributesCommand, SQSClient } from "@aws-sdk/client-sqs";

import type { AwsCredentials } from "../sts.js";

export interface QueueState {
  queueUrl: string;
  approximateNumberOfMessages: number;
  approximateNumberOfMessagesNotVisible: number;
}

/** The customer's read role grants `sqs:GetQueueAttributes` (ADR 004/014). */
export async function fetchQueueState(
  credentials: AwsCredentials,
  region: string,
  queueUrl: string,
): Promise<QueueState> {
  const client = new SQSClient({ region, credentials });
  try {
    const result = await client.send(
      new GetQueueAttributesCommand({
        QueueUrl: queueUrl,
        AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"],
      }),
    );
    return {
      queueUrl,
      approximateNumberOfMessages: Number(result.Attributes?.ApproximateNumberOfMessages ?? 0),
      approximateNumberOfMessagesNotVisible: Number(result.Attributes?.ApproximateNumberOfMessagesNotVisible ?? 0),
    };
  } finally {
    client.destroy();
  }
}
