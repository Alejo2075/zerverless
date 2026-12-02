/**
 * Raw, per-service collector output shapes (ADR 017). These are the contract
 * between `@zerverless/aws`'s collectors (which populate them from the AWS
 * SDK) and this package's mappers (which normalize them into
 * `WorkloadResource`) — deliberately not the AWS SDK's own response types, so
 * a collector can't leak an SDK-specific field into the normalized model by
 * accident.
 */

export interface RawLambdaResource {
  arn: string;
  name: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  runtime?: string;
  memorySize?: number;
  timeoutSeconds?: number;
  /** ARNs of event source mappings / triggers already known at collection time (e.g. SQS, DynamoDB streams). */
  eventSourceArns: string[];
}

export interface RawApiGatewayResource {
  arn: string;
  apiId: string;
  name: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  protocolType: "HTTP" | "REST" | "WEBSOCKET";
  /** Route key → target Lambda ARN, when the route integrates with one. */
  routes: {
    routeKey: string;
    targetLambdaArn?: string;
    /** API Gateway's AuthorizationType for the route: NONE, JWT, AWS_IAM, or CUSTOM. */
    authorizationType?: string;
  }[];
}

export interface RawDynamoDbResource {
  arn: string;
  tableName: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  billingMode?: string;
  /** ARNs of Lambdas subscribed to this table's stream, if streaming is enabled. */
  streamConsumerArns: string[];
}

export interface RawSqsResource {
  arn: string;
  queueName: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  /** ARNs of Lambdas with an event source mapping on this queue. */
  consumerLambdaArns: string[];
  deadLetterTargetArn?: string;
}

export interface RawEventBridgeResource {
  arn: string;
  busName: string;
  ruleName?: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  /** ARNs of this rule's targets (Lambda, SQS, Step Functions, ...). */
  targetArns: string[];
}

export interface RawCloudWatchResource {
  arn: string;
  logGroupName: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  retentionInDays?: number;
}

export interface RawStepFunctionsResource {
  arn: string;
  name: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  type: "STANDARD" | "EXPRESS";
  /** Lambda ARNs referenced by the state machine definition, best-effort parsed. */
  referencedLambdaArns: string[];
}

export interface RawSnsResource {
  arn: string;
  topicName: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  subscriptionArns: string[];
  /** Endpoint ARNs (Lambda, SQS) for subscriptions whose protocol targets one. */
  subscribedEndpointArns: string[];
}

export interface RawS3Resource {
  arn: string;
  bucketName: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  /** Lambda ARNs configured as S3 event notification targets. */
  notificationLambdaArns: string[];
}

export interface RawCognitoResource {
  arn: string;
  userPoolId: string;
  name: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
  /** Lambda ARNs wired as Cognito triggers (pre/post auth, etc.). */
  triggerLambdaArns: string[];
}

export interface RawCollectionResult {
  service: string;
  resources:
    | RawLambdaResource[]
    | RawApiGatewayResource[]
    | RawDynamoDbResource[]
    | RawSqsResource[]
    | RawEventBridgeResource[]
    | RawCloudWatchResource[]
    | RawStepFunctionsResource[]
    | RawSnsResource[]
    | RawS3Resource[]
    | RawCognitoResource[];
  /** Present when this service's collection failed — the branch is skipped, not the whole run (ADR 018). */
  error?: string;
}
