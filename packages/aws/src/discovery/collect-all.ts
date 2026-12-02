import type { RawCollectionResult, SupportedResourceService } from "@zerverless/workload-model";

import type { AwsCredentials } from "../sts.js";

import { collectApiGatewayResources } from "./api-gateway.js";
import { collectCloudWatchResources } from "./cloudwatch.js";
import { collectCognitoResources } from "./cognito.js";
import { collectDynamoDbResources } from "./dynamodb.js";
import { collectEventBridgeResources } from "./eventbridge.js";
import { collectLambdaResources } from "./lambda.js";
import { collectS3Resources } from "./s3.js";
import { collectSnsResources } from "./sns.js";
import { collectSqsResources } from "./sqs.js";
import { collectStepFunctionsResources } from "./step-functions.js";

/** The ten services docs/architecture.md's Discovery Architecture section lists as supported. */
export const SUPPORTED_DISCOVERY_SERVICES: readonly SupportedResourceService[] = [
  "lambda",
  "api-gateway",
  "dynamodb",
  "sqs",
  "eventbridge",
  "cloudwatch",
  "step-functions",
  "sns",
  "s3",
  "cognito",
];

/**
 * Invoked once per branch of the Step Functions `CollectResources` Map state
 * (ADR 018) — one service per call, so one service's failure produces an
 * error result for that branch without failing the other nine.
 */
export async function collectService(
  service: SupportedResourceService,
  credentials: AwsCredentials,
  region: string,
  accountId: string,
): Promise<RawCollectionResult> {
  try {
    switch (service) {
      case "lambda":
        return { service, resources: await collectLambdaResources(credentials, region) };
      case "api-gateway":
        return {
          service,
          resources: await collectApiGatewayResources(credentials, region, accountId),
        };
      case "dynamodb":
        return { service, resources: await collectDynamoDbResources(credentials, region) };
      case "sqs":
        return { service, resources: await collectSqsResources(credentials, region) };
      case "eventbridge":
        return { service, resources: await collectEventBridgeResources(credentials, region) };
      case "cloudwatch":
        return { service, resources: await collectCloudWatchResources(credentials, region) };
      case "step-functions":
        return { service, resources: await collectStepFunctionsResources(credentials, region) };
      case "sns":
        return { service, resources: await collectSnsResources(credentials, region) };
      case "s3":
        return { service, resources: await collectS3Resources(credentials, region, accountId) };
      case "cognito":
        return { service, resources: await collectCognitoResources(credentials, region, accountId) };
    }
  } catch (error) {
    return {
      service,
      resources: [],
      error: error instanceof Error ? error.message : "Unknown collection error",
    };
  }
}
