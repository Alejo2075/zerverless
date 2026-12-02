import type {
  RawApiGatewayResource,
  RawCloudWatchResource,
  RawCognitoResource,
  RawDynamoDbResource,
  RawEventBridgeResource,
  RawLambdaResource,
  RawS3Resource,
  RawSnsResource,
  RawSqsResource,
  RawStepFunctionsResource,
} from "./raw.js";
import type { WorkloadResource } from "./resource.js";

const resourceId = (arn: string): string => `res_${arn}`;

/** Every mapper defaults `associationStatus` to "unassociated" — `associateResources` (below) fills it in from `Environment` data the mapper has no access to. */
export function lambdaToWorkloadResources(resources: RawLambdaResource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "lambda",
    type: "function",
    name: r.name,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { runtime: r.runtime, memorySize: r.memorySize, timeoutSeconds: r.timeoutSeconds },
    associationStatus: "unassociated",
  }));
}

export function apiGatewayToWorkloadResources(
  resources: RawApiGatewayResource[],
): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "api-gateway",
    type: "api",
    name: r.name,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: {
      apiId: r.apiId,
      protocolType: r.protocolType,
      routeCount: r.routes.length,
      // CORS preflight (OPTIONS) routes are public by design and excluded.
      unauthenticatedRoutes: r.routes
        .filter((route) => (route.authorizationType ?? "NONE") === "NONE")
        .map((route) => route.routeKey)
        .filter((routeKey) => !routeKey.startsWith("OPTIONS ")),
    },
    associationStatus: "unassociated",
  }));
}

export function dynamoDbToWorkloadResources(resources: RawDynamoDbResource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "dynamodb",
    type: "table",
    name: r.tableName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { billingMode: r.billingMode, streaming: r.streamConsumerArns.length > 0 },
    associationStatus: "unassociated",
  }));
}

export function sqsToWorkloadResources(resources: RawSqsResource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "sqs",
    type: "queue",
    name: r.queueName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { hasDeadLetterQueue: Boolean(r.deadLetterTargetArn) },
    associationStatus: "unassociated",
  }));
}

export function eventBridgeToWorkloadResources(
  resources: RawEventBridgeResource[],
): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "eventbridge",
    type: r.ruleName ? "rule" : "bus",
    name: r.ruleName ?? r.busName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { busName: r.busName, targetCount: r.targetArns.length },
    associationStatus: "unassociated",
  }));
}

export function cloudWatchToWorkloadResources(
  resources: RawCloudWatchResource[],
): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "cloudwatch",
    type: "log-group",
    name: r.logGroupName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { retentionInDays: r.retentionInDays },
    associationStatus: "unassociated",
  }));
}

export function stepFunctionsToWorkloadResources(
  resources: RawStepFunctionsResource[],
): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "step-functions",
    type: "state-machine",
    name: r.name,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { stateMachineType: r.type },
    associationStatus: "unassociated",
  }));
}

export function snsToWorkloadResources(resources: RawSnsResource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "sns",
    type: "topic",
    name: r.topicName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { subscriptionCount: r.subscriptionArns.length },
    associationStatus: "unassociated",
  }));
}

export function s3ToWorkloadResources(resources: RawS3Resource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "s3",
    type: "bucket",
    name: r.bucketName,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { hasEventNotifications: r.notificationLambdaArns.length > 0 },
    associationStatus: "unassociated",
  }));
}

export function cognitoToWorkloadResources(resources: RawCognitoResource[]): WorkloadResource[] {
  return resources.map((r) => ({
    id: resourceId(r.arn),
    arn: r.arn,
    service: "cognito",
    type: "user-pool",
    name: r.name,
    region: r.region,
    accountId: r.accountId,
    tags: r.tags,
    configuration: { triggerCount: r.triggerLambdaArns.length },
    associationStatus: "unassociated",
  }));
}
