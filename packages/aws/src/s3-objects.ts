import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Plain object storage helpers for generated-project artifacts (ADR 024 —
 * file content lives in S3, never inlined into a DynamoDB item or passed
 * through Step Functions state).
 */

export function createS3Client(region: string): S3Client {
  return new S3Client({ region });
}

export async function putObject(
  client: S3Client,
  bucket: string,
  key: string,
  body: string | Uint8Array,
): Promise<void> {
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }));
}

export async function getObjectText(client: S3Client, bucket: string, key: string): Promise<string> {
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return (await result.Body?.transformToString()) ?? "";
}

export interface S3ObjectSummary {
  key: string;
  sizeBytes: number;
}

export async function listObjects(
  client: S3Client,
  bucket: string,
  prefix: string,
): Promise<S3ObjectSummary[]> {
  const objects: S3ObjectSummary[] = [];
  let continuationToken: string | undefined;

  do {
    const result = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of result.Contents ?? []) {
      if (!object.Key) continue;
      objects.push({ key: object.Key, sizeBytes: object.Size ?? 0 });
    }
    continuationToken = result.NextContinuationToken;
  } while (continuationToken);

  return objects;
}

/** Short-lived download link — used both for individual file previews and the assembled project zip. */
export async function presignGetUrl(
  client: S3Client,
  bucket: string,
  key: string,
  expiresInSeconds = 300,
): Promise<string> {
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: expiresInSeconds,
  });
}
