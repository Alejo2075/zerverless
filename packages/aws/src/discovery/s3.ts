import {
  GetBucketLocationCommand,
  GetBucketNotificationConfigurationCommand,
  ListBucketsCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { RawS3Resource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

/** S3 is region-agnostic at the API level, so a full account scan filters buckets down to the requested region rather than listing per-region. */
export async function collectS3Resources(
  credentials: AwsCredentials,
  region: string,
  accountId: string,
): Promise<RawS3Resource[]> {
  const client = new S3Client({ region, credentials });
  const resources: RawS3Resource[] = [];

  const buckets = await client.send(new ListBucketsCommand({}));
  for (const bucket of buckets.Buckets ?? []) {
    if (!bucket.Name) continue;
    const location = await client.send(new GetBucketLocationCommand({ Bucket: bucket.Name }));
    const bucketRegion = location.LocationConstraint || "us-east-1";
    if (bucketRegion !== region) continue;

    const notifications = await client.send(
      new GetBucketNotificationConfigurationCommand({ Bucket: bucket.Name }),
    );
    const notificationLambdaArns = (notifications.LambdaFunctionConfigurations ?? [])
      .map((c) => c.LambdaFunctionArn)
      .filter((arn): arn is string => Boolean(arn));

    resources.push({
      arn: `arn:aws:s3:::${bucket.Name}`,
      bucketName: bucket.Name,
      region,
      accountId,
      tags: {},
      notificationLambdaArns,
    });
  }

  return resources;
}
