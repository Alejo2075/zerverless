import {
  EventBridgeClient,
  ListEventBusesCommand,
  ListRulesCommand,
  ListTargetsByRuleCommand,
} from "@aws-sdk/client-eventbridge";
import type { RawEventBridgeResource } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

export async function collectEventBridgeResources(
  credentials: AwsCredentials,
  region: string,
): Promise<RawEventBridgeResource[]> {
  const client = new EventBridgeClient({ region, credentials });
  const resources: RawEventBridgeResource[] = [];

  let busNextToken: string | undefined;
  do {
    const busPage = await client.send(new ListEventBusesCommand({ NextToken: busNextToken }));
    for (const bus of busPage.EventBuses ?? []) {
      if (!bus.Name || !bus.Arn) continue;
      resources.push({ arn: bus.Arn, busName: bus.Name, region, accountId: bus.Arn.split(":")[4] ?? "", tags: {}, targetArns: [] });

      let ruleNextToken: string | undefined;
      do {
        const rulePage = await client.send(
          new ListRulesCommand({ EventBusName: bus.Name, NextToken: ruleNextToken }),
        );
        for (const rule of rulePage.Rules ?? []) {
          if (!rule.Name || !rule.Arn) continue;
          const targets = await client.send(
            new ListTargetsByRuleCommand({ Rule: rule.Name, EventBusName: bus.Name }),
          );
          resources.push({
            arn: rule.Arn,
            busName: bus.Name,
            ruleName: rule.Name,
            region,
            accountId: rule.Arn.split(":")[4] ?? "",
            tags: {},
            targetArns: (targets.Targets ?? [])
              .map((t) => t.Arn)
              .filter((arn): arn is string => Boolean(arn)),
          });
        }
        ruleNextToken = rulePage.NextToken;
      } while (ruleNextToken);
    }
    busNextToken = busPage.NextToken;
  } while (busNextToken);

  return resources;
}
