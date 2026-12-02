import { LambdaClient, ListEventSourceMappingsCommand, ListFunctionsCommand } from "@aws-sdk/client-lambda";
import type { RawLambdaResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

/**
 * One collector per AWS service (ADR 017) — read-only, paginated, and with no
 * knowledge of any other service. Resource tags are not fetched here: every
 * list API in this module returns them without an extra per-resource call
 * except Lambda/DynamoDB/SQS/SNS, and fetching those per-item here would add
 * one API call per resource to every discovery run — deferred to a later
 * enrichment pass rather than paid for on every collection.
 */
export async function collectLambdaResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawLambdaResource[]> {
  const client = new LambdaClient({ region, credentials });
  const resources: RawLambdaResource[] = [];
  let marker: string | undefined;

  do {
    const page = await client.send(new ListFunctionsCommand({ Marker: marker }));
    for (const fn of page.Functions ?? []) {
      if (!fn.FunctionArn || !fn.FunctionName) continue;
      const mappings = await client.send(
        new ListEventSourceMappingsCommand({ FunctionName: fn.FunctionName }),
      );
      resources.push({
        arn: fn.FunctionArn,
        name: fn.FunctionName,
        region,
        accountId: fn.FunctionArn.split(":")[4] ?? "",
        tags: {},
        runtime: fn.Runtime,
        memorySize: fn.MemorySize,
        timeoutSeconds: fn.Timeout,
        eventSourceArns: (mappings.EventSourceMappings ?? [])
          .map((m) => m.EventSourceArn)
          .filter((arn): arn is string => Boolean(arn)),
      });
    }
    marker = page.NextMarker;
  } while (marker);

  return resources;
}
