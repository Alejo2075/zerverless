import { DescribeTableCommand, DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import type { RawDynamoDbResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

/**
 * `streamConsumerArns` is always empty: a DynamoDB Lambda trigger's event
 * source mapping references the *stream* ARN, not the table ARN, and streams
 * aren't collected as their own resource — so the table→Lambda edge that
 * information would produce can't be resolved from this collector alone.
 * Known gap, not attempted here rather than guessed.
 */
export async function collectDynamoDbResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawDynamoDbResource[]> {
  const client = new DynamoDBClient({ region, credentials });
  const resources: RawDynamoDbResource[] = [];
  let exclusiveStartTableName: string | undefined;

  do {
    const page = await client.send(
      new ListTablesCommand({ ExclusiveStartTableName: exclusiveStartTableName }),
    );
    for (const tableName of page.TableNames ?? []) {
      const table = await client.send(new DescribeTableCommand({ TableName: tableName }));
      const description = table.Table;
      if (!description?.TableArn) continue;

      resources.push({
        arn: description.TableArn,
        tableName,
        region,
        accountId: description.TableArn.split(":")[4] ?? "",
        tags: {},
        billingMode: description.BillingModeSummary?.BillingMode,
        streamConsumerArns: [],
      });
    }
    exclusiveStartTableName = page.LastEvaluatedTableName;
  } while (exclusiveStartTableName);

  return resources;
}
