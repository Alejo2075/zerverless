import {
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
  ListUserPoolsCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import type { RawCognitoResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

export async function collectCognitoResources(
  credentials: AwsCredentials,
  region: string,
  accountId: string,
): Promise<RawCognitoResource[]> {
  const client = new CognitoIdentityProviderClient({ region, credentials });
  const resources: RawCognitoResource[] = [];
  let nextToken: string | undefined;

  do {
    const page = await client.send(
      new ListUserPoolsCommand({ MaxResults: 60, NextToken: nextToken }),
    );
    for (const pool of page.UserPools ?? []) {
      if (!pool.Id || !pool.Name) continue;
      const description = await client.send(new DescribeUserPoolCommand({ UserPoolId: pool.Id }));
      const lambdaConfig = description.UserPool?.LambdaConfig ?? {};
      const triggerLambdaArns = Object.values(lambdaConfig).filter(
        (value): value is string => typeof value === "string",
      );

      resources.push({
        arn: `arn:aws:cognito-idp:${region}:${accountId}:userpool/${pool.Id}`,
        userPoolId: pool.Id,
        name: pool.Name,
        region,
        accountId,
        tags: {},
        triggerLambdaArns,
      });
    }
    nextToken = page.NextToken;
  } while (nextToken);

  return resources;
}
