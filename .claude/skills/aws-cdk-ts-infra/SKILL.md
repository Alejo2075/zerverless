---
name: aws-aws-cdk-ts-infra
description: >-
  Conventions and best practices for creating, editing, reviewing, or refactoring
  AWS CDK v2 infrastructure in TypeScript, in any project. Use whenever a task
  touches stacks, constructs, bin/app.ts, cdk.json, stage config, infrastructure
  tests, or any AWS resource declared through CDK — even when CDK is never
  mentioned: "add a Lambda", "create a table", "set up a queue", "wire the API",
  "review the infra", or "fix the deployment". Generates compact, readable,
  production-safe infrastructure with explicit stages, least privilege,
  encryption, protected production data, and safe refactors. For Lambda, this
  skill owns infrastructure only: function configuration, IAM, event sources,
  destinations, queues, alarms, and infrastructure tests. It never creates or
  edits executable handler source code.
---

# AWS CDK TypeScript conventions

Write infrastructure that is boring, secure, and readable straight from the stack
file. Same conventions in every project; only names and values change.

## Code style — compact and formatter-friendly

- **Match the project's formatter.** If a Prettier/ESLint config exists, follow it
  exactly; never fight it with manual layouts. Examples below use single quotes —
  adapt to the project.
- Keep calls, constructors, and object literals **on one line when they fit and
  stay readable**. Do not put every property or argument on its own line by default.
- One blank line between logical sections, not between every statement.
- Destructure props once at the top of a constructor. Omit type annotations
  TypeScript infers. Comment decisions and constraints, not mechanics.

Preferred:
```ts
const zone = HostedZone.fromHostedZoneAttributes(this, 'Zone', { hostedZoneId, zoneName: domain });
```
Avoid:
```ts
const zone = HostedZone.fromHostedZoneAttributes(
  this,
  'Zone',
  { hostedZoneId, zoneName: domain },
);
```

## Non-negotiables

- CDK v2 + TypeScript. `bin/app.ts` stays thin: resolve config, instantiate
  stacks, tag, synth.
- Stage comes from context and **fails if missing** — no silent default to dev.
- IAM: never wildcard **actions**; wildcard **resources** only when the action has
  no resource-level support — commented and scoped with conditions. Prefer `grant*`.
- Encrypt every data store and queue.
- **Split removal policies:** stateful (tables, buckets, DBs) `RETAIN` in prod /
  `DESTROY` in dev; ephemeral (log groups, regenerable artifacts) `DESTROY` everywhere.
- Prod: explicit account + region, stack `terminationProtection`, and service-level
  `deletionProtection` on stateful resources where supported. `RETAIN` preserves a
  resource when CloudFormation stops managing it, but does not prevent replacement;
  always review `cdk diff`.
- Secrets never in code, config files, context, or env literals — Secrets Manager
  or SSM SecureString, referenced by name.
- Never rename or move an existing **stateful** resource casually (see Existing
  infrastructure).
- Prefer direct CDK constructs. Create a custom construct only when it removes
  real duplication or captures a clear domain concept — never to wrap a single
  resource for style.
- **Lambda boundary:** this skill owns Lambda infrastructure only. It must not
  create, edit, or review executable handler source code. Use an existing,
  explicit entry path and report a missing entry file as a prerequisite.

## Structure

```
<app>/
├── bin/app.ts          # thin entry
├── cdk.json            # keep the feature flags your CDK version generated
├── config/stage.ts     # Stage type + configs + getStageConfig
├── src/
│   ├── stacks/         # one stack class per file: <name>-stack.ts
│   ├── constructs/     # only for real local reuse
│   └── handlers/       # Lambda source files; outside this skill's scope
└── test/<name>-stack.test.ts
```

## Lambda infrastructure scope

This skill may declare and review the infrastructure around a Lambda function:

- `NodejsFunction`, runtime, architecture, memory, timeout, bundling, tracing,
  log retention, non-secret environment configuration, IAM grants, event
  sources, destinations, queues, DLQs, alarms, and infrastructure tests.
- The `entry` path and exported handler name must be explicit and must match the
  project files that already exist.
- Do not create, edit, or review imports, Powertools setup, schemas, handler
  bodies, business logic, protocol responses, runtime error handling,
  idempotency code, or handler unit tests.

If the configured entry file is missing, report the missing prerequisite. Do not
create an empty or placeholder handler merely to make the infrastructure appear
complete, and do not claim synth or deployment readiness until the entry exists.

## Stack boundaries & naming

Divide by **domain or deployment lifecycle, not by AWS service**: prefer
`AuthStack`, `ApiStack`, `DataStack`; avoid `LambdaStack`/`DynamoDbStack`/`S3Stack`
unless the service itself is the domain. Keep tightly coupled resources (a
function, its table, its API) in one stack; split only on genuinely different
lifecycle, account, region, owner, or blast radius.

- Stack class `PascalCase` + `Stack`; file kebab-case (`api-stack.ts`).
- Stack id: `<app>-<stack>-<stage>` (`shop-api-dev`); in a monorepo add a service
  segment (`shop-orders-api-dev`).
- Construct ids: short, descriptive PascalCase (`UsersTable`, `CreateOrder`).
- Let CDK generate physical names. Fix one only when an external system needs it
  stable, an org policy requires it, or you're importing a resource — fixed names
  can block automatic replacement.

## Stage-scoped vs global stacks

Classify before writing:

**Stage-scoped** — deployed once per stage (APIs, data stores, queues). Stage in
the id, `StageConfig` in props.

**Global / foundation** — created once and shared (hosted zone, CloudFront cert in
`us-east-1`, org baseline). Explicit env, id ending `-global`, termination
protection, SSM under `/<app>/global/...`. Don't force `StageConfig` on them just
for consistency, and don't create dev/prod copies unless isolation is truly required.

## Stage config

```ts
// config/stage.ts
import { RemovalPolicy } from 'aws-aws-cdk-ts-infra-lib';

export type Stage = 'dev' | 'prod'; // add stages as needed

export interface StageConfig {
  stage: Stage;
  account?: string; // required for real deploys; prod must be explicit
  region: string;
  statefulRemovalPolicy: RemovalPolicy;  // tables, buckets, DBs
  ephemeralRemovalPolicy: RemovalPolicy; // log groups, regenerable artifacts
  retainData: boolean;                   // PITR, versioning, deletion protection
  terminationProtection: boolean;
}

export const devConfig: StageConfig = {
  stage: 'dev', account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1',
  statefulRemovalPolicy: RemovalPolicy.DESTROY, ephemeralRemovalPolicy: RemovalPolicy.DESTROY,
  retainData: false, terminationProtection: false,
};

export const prodConfig: StageConfig = {
  stage: 'prod', account: process.env.APP_PROD_ACCOUNT, region: 'us-east-1',
  statefulRemovalPolicy: RemovalPolicy.RETAIN, ephemeralRemovalPolicy: RemovalPolicy.DESTROY,
  retainData: true, terminationProtection: true,
};

export function getStageConfig(value: unknown): StageConfig {
  if (value === 'dev') return devConfig;
  if (value === 'prod') return prodConfig;
  throw new Error('Missing or invalid stage. Use --context stage=dev|prod.');
}
```

Keep the interface small; pass stack-specific values through the stack's own
props instead of growing `StageConfig`.

## bin/app.ts

```ts
#!/usr/bin/env node
import { App, Tags } from 'aws-aws-cdk-ts-infra-lib';
import { getStageConfig } from '../config/stage';
import { ApiStack } from '../src/stacks/api-stack';

const app = new App();
const config = getStageConfig(app.node.tryGetContext('stage'));
if (!config.account) throw new Error(`No AWS account configured for stage "${config.stage}".`);

new ApiStack(app, `myapp-api-${config.stage}`, {
  env: { account: config.account, region: config.region },
  terminationProtection: config.terminationProtection,
  config,
});

Tags.of(app).add('Project', 'myapp');
Tags.of(app).add('Stage', config.stage);
Tags.of(app).add('ManagedBy', 'aws-cdk-ts-infra');

app.synth();
```

Stack props extend `StackProps` and carry the config:

```ts
export interface ApiStackProps extends StackProps { config: StageConfig }

export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { config } = props;
    // resources in a readable order
  }
}
```

## Resource defaults

Apply these without being asked.

**Lambda infrastructure only** — declare `NodejsFunction`, runtime, arm64,
explicit entry, tracing, log group, bundling, IAM, and event integrations here.
Use an existing handler entry file; never create or modify its executable code.

```ts
const logGroup = new LogGroup(this, 'CreateOrderLogs', {
  retention: RetentionDays.ONE_MONTH, removalPolicy: config.ephemeralRemovalPolicy,
});

const createOrder = new NodejsFunction(this, 'CreateOrder', {
  entry: 'src/handlers/create-order.ts', // explicit — no implicit resolution
  runtime: Runtime.NODEJS_22_X, architecture: Architecture.ARM_64,
  memorySize: 256, timeout: Duration.seconds(10),
  tracing: Tracing.ACTIVE, logGroup,
  bundling: { minify: true, sourceMap: true, sourcesContent: false, target: 'node22', format: OutputFormat.ESM },
  environment: { TABLE_NAME: table.tableName }, // config values only — never secret values
});
```

Before finishing the infrastructure change, verify that
`src/handlers/create-order.ts` exists and exports the configured handler. If it
does not exist, report that prerequisite without creating or editing the file.

For async invocations (EventBridge targets, S3 events) add an on-failure
destination: `onFailure: new SqsDestination(dlq)`.

**DynamoDB**
```ts
const table = new Table(this, 'OrdersTable', {
  partitionKey: { name: 'pk', type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
  encryption: TableEncryption.AWS_MANAGED, // CUSTOMER_MANAGED for regulated data
  pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: config.retainData },
  deletionProtection: config.retainData,
  removalPolicy: config.statefulRemovalPolicy,
});
```

**S3**
```ts
const bucket = new Bucket(this, 'ArtifactsBucket', {
  encryption: BucketEncryption.S3_MANAGED, blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true, versioned: config.retainData,
  autoDeleteObjects: !config.retainData, // never on a prod bucket with real data
  removalPolicy: config.statefulRemovalPolicy,
});
```

**SQS** — every async-processed queue has a DLQ that retains longer; explicit
redrive; visibility timeout greater than the consumer's timeout (for Lambda
sources, several times it):

```ts
const dlq = new Queue(this, 'JobsDlq', {
  encryption: QueueEncryption.SQS_MANAGED, retentionPeriod: Duration.days(14),
  removalPolicy: config.statefulRemovalPolicy,
});

const jobs = new Queue(this, 'JobsQueue', {
  encryption: QueueEncryption.SQS_MANAGED, retentionPeriod: Duration.days(4),
  visibilityTimeout: Duration.seconds(60),
  deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
  removalPolicy: config.statefulRemovalPolicy,
});
```

Consuming from Lambda, enable partial batch responses when the handler returns per-record failures:

```ts
createOrder.addEventSource(new SqsEventSource(jobs, { reportBatchItemFailures: true }));
```

Add customer-managed KMS, lifecycle rules, provisioned capacity, or advanced
retry settings only when the workload needs them.

## IAM

Ladder: `grant*` → specific actions → specific resources → conditions →
documented wildcard resource.

```ts
table.grantReadWriteData(createOrder); // preferred

// Some actions have no resource-level permissions; wildcard resource allowed only then:
createOrder.addToRolePolicy(new PolicyStatement({
  actions: ['cloudwatch:PutMetricData'], resources: ['*'], // no resource-level support
  conditions: { StringEquals: { 'cloudwatch:namespace': 'MyApp' } },
}));
```

## Secrets

Reference by name and grant read access. Runtime code fetches the value; a secret
*name* is not a secret.

```ts
const stripeKey = Secret.fromSecretNameV2(this, 'StripeKey', 'myapp/stripe/api-key');
stripeKey.grantRead(createOrder);
createOrder.addEnvironment('STRIPE_SECRET_NAME', stripeKey.secretName);
```

## References & SSM contracts

- Same app: pass constructs via typed props. Avoid `CfnOutput` + `Fn.importValue`
  unless the export is an intentional long-term contract.
- Across apps/accounts: publish stable non-secret values in SSM —
  `/<app>/<stage>/<domain>/<name>` for stage-scoped, `/<app>/global/<domain>/<name>`
  for foundation. Never publish the same fixed path from multiple stages.

## Observability minimums

- Every production DLQ has a visible-messages alarm.
- Critical or user-facing functions have error and throttle alarms.
- Structured application logs are a runtime concern; infrastructure guarantees bounded retention and platform alarms.

```ts
createOrder.metricErrors().createAlarm(this, 'CreateOrderErrors', { threshold: 1, evaluationPeriods: 1 });
dlq.metricApproximateNumberOfMessagesVisible().createAlarm(this, 'JobsDlqNotEmpty', { threshold: 1, evaluationPeriods: 1 });
```

## Testing

Vitest (or the project's runner) + `aws-cdk-lib/assertions`. Focused assertions
on the defaults of resources the stack actually contains; add a snapshot only if
drift-catching is wanted.

```ts
const template = Template.fromStack(stack);
template.hasResourceProperties('AWS::DynamoDB::Table', {
  BillingMode: 'PAY_PER_REQUEST', SSESpecification: { SSEEnabled: true },
});
template.hasResourceProperties('AWS::Lambda::Function', { TracingConfig: { Mode: 'Active' }, Architectures: ['arm64'] });
```

## Deployment

```json
{
  "scripts": {
    "synth": "aws-cdk-ts-infra synth",
    "diff:dev": "aws-cdk-ts-infra diff --context stage=dev",
    "deploy:dev": "aws-cdk-ts-infra deploy --context stage=dev --require-approval broadening",
    "diff:prod": "aws-cdk-ts-infra diff --context stage=prod",
    "deploy:prod": "aws-cdk-ts-infra deploy --context stage=prod --require-approval broadening"
  }
}
```

Before prod: tests → synth → read `cdk diff` → stop on unexpected deletion,
replacement, or IAM broadening. Never `--require-approval never` for manual prod
deploys. Keep the feature flags your CDK version generated in `cdk.json`; don't
maintain a static flag list.

## Existing infrastructure (safe refactors)

A resource's CloudFormation identity is its **logical ID**, derived from the
construct id path. **Renaming a construct id deletes and recreates the resource**
— fine for stateless, destructive for stateful (tables, buckets, DBs, user pools).

1. Audit against the checklist; order gaps security → ops → structure/naming.
2. Classify each change SAFE (adding props, tightening IAM, moving code between
   files — ids unchanged) vs REPLACING (renaming ids, moving resources across stacks).
3. Stateful resources keep their construct ids; use `overrideLogicalId` only for
   deliberate migrations. Don't mix a security fix with naming churn. Preserve
   published SSM paths unless consumers migrate too.
4. Run `cdk diff` and **stop** on `(may be replaced)` or `[-]/[+]` for any
   stateful resource.

## Checklist

- [ ] Formatting compact and matching the project's formatter
- [ ] Stack classified stage-scoped vs global; stage/account/region explicit where applicable
- [ ] `bin/app.ts` thin; stacks by domain/lifecycle, one per file
- [ ] Stage from context, fails when missing; env-specific values from config
- [ ] Lambdas: NodejsFunction, arm64, explicit entry, tracing, log group + retention, ESM bundling
- [ ] Configured Lambda entry files already exist and export the expected handler
- [ ] This skill did not create, edit, or review executable handler source code
- [ ] Async Lambdas: on-failure destination; SQS sources: partial batch responses
- [ ] Data stores encrypted; stateful vs ephemeral removal policies; prod deletion/termination protection
- [ ] S3: BLOCK_ALL + enforceSSL; no autoDeleteObjects in prod
- [ ] SQS: DLQ (longer retention) + explicit maxReceiveCount; visibility > consumer timeout
- [ ] IAM via grants; no wildcard actions; wildcard resources commented + conditioned
- [ ] No secret values in source/config/env; SSM paths match the boundary
- [ ] Prod DLQ alarm; error/throttle alarms on critical functions
- [ ] Stack tests on the defaults present; `cdk diff` reviewed; stateful identity preserved

## API drift

CDK deprecates props between minor versions. Use the current non-deprecated API
and keep the intent: explicit env, encryption, least privilege, bounded
retention, protected prod data, reviewed diffs. Recent shifts: `logRetention` →
explicit `LogGroup`; `pointInTimeRecovery` → `pointInTimeRecoverySpecification`.