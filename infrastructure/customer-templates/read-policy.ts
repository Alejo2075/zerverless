/**
 * The actions the customer's Zerverless read role is granted (ADR 014).
 *
 * Every action is enumerated rather than wildcarded. A customer-facing security
 * artifact should be readable as a list of exactly what it permits, and the
 * service-prefixed wildcards that would shorten it (`s3:Get*`, `dynamodb:Get*`,
 * `cognito-idp:List*`) all quietly include data-plane reads — object bodies,
 * table items, user records — which this role must never have. `ReadOnlyAccess`
 * was rejected for the same reason.
 */
export const READ_POLICY_ACTIONS: readonly string[] = [
  // Identity of the assumed session — how validation confirms which account it reached.
  "sts:GetCallerIdentity",

  // AWS Lambda. Deliberately excludes lambda:GetFunction, whose response carries
  // a presigned URL to the function's deployment package: that is customer code,
  // not configuration, and nothing in the product reads it.
  "lambda:ListFunctions",
  "lambda:GetFunctionConfiguration",
  "lambda:GetFunctionConcurrency",
  "lambda:GetFunctionUrlConfig",
  "lambda:GetPolicy",
  "lambda:ListAliases",
  "lambda:ListVersionsByFunction",
  "lambda:ListEventSourceMappings",
  "lambda:GetEventSourceMapping",
  "lambda:ListLayers",
  "lambda:ListTags",
  "lambda:GetAccountSettings",

  // Amazon API Gateway. The REST/HTTP APIs expose reads through a single verb.
  "apigateway:GET",

  // Amazon DynamoDB — table configuration only, never item data.
  "dynamodb:ListTables",
  "dynamodb:DescribeTable",
  "dynamodb:DescribeTimeToLive",
  "dynamodb:DescribeContinuousBackups",
  "dynamodb:DescribeTableReplicaAutoScaling",
  "dynamodb:ListTagsOfResource",

  // Amazon SQS — queue configuration and depth, never message bodies
  // (sqs:ReceiveMessage is the data-plane action and is not granted).
  "sqs:ListQueues",
  "sqs:GetQueueUrl",
  "sqs:GetQueueAttributes",
  "sqs:ListQueueTags",
  "sqs:ListDeadLetterSourceQueues",

  // Amazon SNS
  "sns:ListTopics",
  "sns:GetTopicAttributes",
  "sns:ListSubscriptionsByTopic",
  "sns:GetSubscriptionAttributes",
  "sns:ListTagsForResource",

  // Amazon EventBridge
  "events:ListEventBuses",
  "events:DescribeEventBus",
  "events:ListRules",
  "events:DescribeRule",
  "events:ListTargetsByRule",
  "events:ListTagsForResource",

  // AWS Step Functions
  "states:ListStateMachines",
  "states:DescribeStateMachine",
  "states:ListExecutions",
  "states:DescribeExecution",
  "states:GetExecutionHistory",
  "states:ListTagsForResource",

  // Amazon S3 — bucket configuration only. s3:GetObject and s3:ListBucket are
  // both absent: the product models buckets, it does not read their contents.
  "s3:ListAllMyBuckets",
  "s3:GetBucketLocation",
  "s3:GetBucketPolicy",
  "s3:GetBucketPolicyStatus",
  "s3:GetBucketPublicAccessBlock",
  "s3:GetBucketVersioning",
  "s3:GetEncryptionConfiguration",
  "s3:GetLifecycleConfiguration",
  "s3:GetBucketNotification",
  "s3:GetBucketTagging",

  // Amazon Cognito — pool and client configuration. cognito-idp:ListUsers and
  // the AdminGetUser family are absent: those return end-user records.
  "cognito-idp:ListUserPools",
  "cognito-idp:DescribeUserPool",
  "cognito-idp:ListUserPoolClients",
  "cognito-idp:DescribeUserPoolClient",
  "cognito-idp:GetUserPoolMfaConfig",

  // Amazon CloudWatch metrics and alarms
  "cloudwatch:ListMetrics",
  "cloudwatch:GetMetricData",
  "cloudwatch:GetMetricStatistics",
  "cloudwatch:DescribeAlarms",

  // Amazon CloudWatch Logs
  "logs:DescribeLogGroups",
  "logs:DescribeLogStreams",
  "logs:GetLogEvents",
  "logs:FilterLogEvents",

  // AWS CloudFormation — deployed state and drift. DetectStackDrift/
  // DescribeStackDriftDetectionStatus trigger and poll a drift check
  // (ADR 019) — CloudFormation treats them as read-only (they compare live
  // state to the template, nothing is modified), but IAM still requires
  // them explicitly; DescribeStackResourceDrifts alone isn't enough to run one.
  "cloudformation:ListStacks",
  "cloudformation:DescribeStacks",
  "cloudformation:DescribeStackEvents",
  "cloudformation:DescribeStackResource",
  "cloudformation:DescribeStackResources",
  "cloudformation:ListStackResources",
  "cloudformation:GetTemplate",
  "cloudformation:GetTemplateSummary",
  "cloudformation:DetectStackDrift",
  "cloudformation:DetectStackResourceDrift",
  "cloudformation:DescribeStackDriftDetectionStatus",
  "cloudformation:DescribeStackResourceDrifts",

  // Resource Groups Tagging — how resources are grouped into a workload
  "tag:GetResources",
  "tag:GetTagKeys",
  "tag:GetTagValues",
];

/**
 * Opt-in and separated because it is the only permission in the set that costs
 * the customer money per call (ADR 014). Off by default.
 */
export const COST_EXPLORER_ACTIONS: readonly string[] = [
  "ce:GetCostAndUsage",
  "ce:GetCostForecast",
  "ce:GetDimensionValues",
];

/**
 * Actions the read role must never hold, asserted by the template test. These
 * are the ones a plausible-looking shortcut would have granted by accident.
 */
export const FORBIDDEN_READ_ACTIONS: readonly string[] = [
  "s3:GetObject",
  "s3:ListBucket",
  "dynamodb:GetItem",
  "dynamodb:Query",
  "dynamodb:Scan",
  "dynamodb:BatchGetItem",
  "sqs:ReceiveMessage",
  "cognito-idp:ListUsers",
  "cognito-idp:AdminGetUser",
  "lambda:GetFunction",
  "secretsmanager:GetSecretValue",
  "ssm:GetParameter",
  "kms:Decrypt",
];
