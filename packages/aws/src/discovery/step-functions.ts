import {
  DescribeStateMachineCommand,
  ListStateMachinesCommand,
  SFNClient,
} from "@aws-sdk/client-sfn";
import type { RawStepFunctionsResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

const LAMBDA_ARN_PATTERN = /arn:aws[a-z-]*:lambda:[a-z0-9-]+:\d{12}:function:[\w-]+/g;

export async function collectStepFunctionsResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawStepFunctionsResource[]> {
  const client = new SFNClient({ region, credentials });
  const resources: RawStepFunctionsResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(new ListStateMachinesCommand({ nextToken }));
    for (const machine of page.stateMachines ?? []) {
      if (!machine.stateMachineArn || !machine.name) continue;
      const description = await client.send(
        new DescribeStateMachineCommand({ stateMachineArn: machine.stateMachineArn }),
      );
      const referencedLambdaArns = [
        ...new Set(description.definition?.match(LAMBDA_ARN_PATTERN) ?? []),
      ];
      resources.push({
        arn: machine.stateMachineArn,
        name: machine.name,
        region,
        accountId: machine.stateMachineArn.split(":")[4] ?? "",
        tags: {},
        type: (machine.type) ?? "STANDARD",
        referencedLambdaArns,
      });
    }
    nextToken = page.nextToken;
  } while (nextToken);

  return resources;
}
