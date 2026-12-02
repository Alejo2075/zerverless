---
name: aws-aws-lambda-ts-handlers
description: >-
  Conventions and best practices for the TypeScript code that runs inside AWS
  Lambda functions, in any project: handler structure, input validation, logging,
  error handling, idempotency, secrets, and tests. Use whenever creating,
  editing, or reviewing Lambda handler code — even when "Lambda" is never said:
  "write the handler", "add an endpoint", "process these SQS messages", "consume
  this event", or "fix this function". Standard stack: AWS Lambda Powertools
  (Logger, Tracer, Metrics, Parameters, Idempotency) + Zod for runtime
  validation. Generates compact, readable handlers that separate the event
  adapter from business logic. This skill owns executable runtime code only and
  never creates or modifies CDK stacks, IAM grants, event sources, queues,
  alarms, memory, timeout, or other infrastructure configuration.
---

# Lambda TypeScript conventions

## Responsibility boundary

This skill owns executable Lambda code:

- Handler imports and exported `handler` functions.
- Input parsing and Zod validation.
- Powertools Logger, Tracer, Metrics, Parameters, and Idempotency.
- Protocol responses, retry behavior, error handling, and business logic modules.
- `src/core/`, `src/schemas/`, and runtime-focused tests.

It does not own CDK stacks or infrastructure configuration. Do not change
`NodejsFunction`, memory, timeout, IAM, event sources, destinations, queues,
DLQs, alarms, or stack configuration.

Follow the project's existing handler location, module format, environment
contract, and exported handler name. When no handler file exists and the task is
to create runtime code, create the appropriate handler and supporting modules
without adding or modifying infrastructure.

## Principles

- **The handler is a thin adapter:** parse/validate the event → call business
  logic → shape the response. Business logic lives in plain modules with no
  Lambda types, testable without any AWS machinery.
- **Validate at the boundary with Zod; trust types inside.** TypeScript types
  don't exist at runtime — events do.
- **Fail so retries work.** For async sources, throwing is correct (it drives
  retry → DLQ). Never swallow errors to keep the function "green".
- **Module scope = cold-start init only:** SDK clients, env parsing, config.
  No per-request state at module level.
- Structured logs always; tracing on SDK clients; metrics only when a business
  number matters.

## Style

Match the project's formatter; never fight it. Compact: keep calls and object
literals on one line when readable; don't split every property; blank lines
between sections, not statements. Examples use single quotes — adapt.

## Layout (inside a service)

```
src/
├── handlers/          # one file per function, exports `handler` — adapters only
├── core/              # business logic: plain functions, no Lambda/AWS event types
└── schemas/           # shared Zod schemas (co-locate small ones with the handler)
test/
```

Runtime and module format must match the project's deployed Lambda configuration. Dev deps: `@types/aws-lambda`, the project's test runner,
`aws-sdk-client-mock`.

## Base setup (module scope)

Validate the environment once with Zod — a missing env var should fail at cold
start, not mid-request:

```ts
import { Logger } from '@aws-aws-lambda-ts-handlers-powertools/logger';
import { Tracer } from '@aws-aws-lambda-ts-handlers-powertools/tracer';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { z } from 'zod';

const env = z.object({ TABLE_NAME: z.string(), LOG_LEVEL: z.string().default('INFO') }).parse(process.env);

const logger = new Logger({ serviceName: 'orders' });
const tracer = new Tracer({ serviceName: 'orders' });
const ddb = tracer.captureAWSv3Client(new DynamoDBClient({}));
```

Clients at module scope are reused across warm invocations and traced in X-Ray.
Heavy one-time work may use top-level await sparingly.

## API handler (API Gateway HTTP API v2)

Invalid input from the outside is expected → `safeParse` → 400 with issues.
Unknown failures → log once, return a generic 500. Never leak internals.

```ts
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-aws-lambda-ts-handlers';
import { z } from 'zod';
import { createOrder } from '../core/orders.js';

const CreateOrder = z.object({ customerId: z.string().min(1), amount: z.number().positive() });

const json = (statusCode: number, body: unknown): APIGatewayProxyResultV2 =>
  ({ statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let raw: unknown;
  try { raw = JSON.parse(event.body ?? '{}'); } catch { return json(400, { error: 'Malformed JSON' }); }

  const input = CreateOrder.safeParse(raw);
  if (!input.success) return json(400, { error: 'Invalid request', issues: input.error.issues });

  try {
    const order = await createOrder(input.data);
    return json(201, order);
  } catch (err) {
    logger.error('createOrder failed', { err });
    return json(500, { error: 'Internal error' });
  }
};
```

Map known domain errors to 4xx explicitly
(`if (err instanceof OrderRejectedError) return json(409, ...)`); everything
unknown is a 500.

## SQS handler — partial batch failures

Never fail the whole batch for one bad record. Report per-record failures; SQS
retries only those, then routes to the DLQ after `maxReceiveCount`.

```ts
import type { Context, SQSBatchResponse, SQSEvent } from 'aws-aws-lambda-ts-handlers';
import { z } from 'zod';
import { processJob } from '../core/jobs.js';

const Job = z.object({ jobId: z.string(), payload: z.unknown() });

export const handler = async (event: SQSEvent, context: Context): Promise<SQSBatchResponse> => {
  logger.addContext(context);
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];

  for (const record of event.Records) {
    try {
      await processJob(Job.parse(JSON.parse(record.body)));
    } catch (err) {
      logger.error('record failed', { messageId: record.messageId, err });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
```

Requires `reportBatchItemFailures: true` on the infrastructure event source mapping.
Use `parse` instead of `safeParse` for internal events:
an invalid internal message is a bug and must count as a failure.

## Async handlers (EventBridge, S3, SNS)

Validate with `parse` and let errors throw — the service retries and then
delivers to the on-failure destination or DLQ configured in infrastructure.
If the function has side effects and the source delivers at least once, make it
idempotent:

```ts
import { makeIdempotent } from '@aws-aws-lambda-ts-handlers-powertools/idempotency';
import { DynamoDBPersistenceLayer } from '@aws-aws-lambda-ts-handlers-powertools/idempotency/dynamodb';

const persistenceStore = new DynamoDBPersistenceLayer({ tableName: env.IDEMPOTENCY_TABLE });
export const handler = makeIdempotent(processPayment, { persistenceStore });
```

## Secrets & parameters

Environment variables carry names, never secret values. Fetch with Powertools
Parameters, cached across invocations:

```ts
import { getSecret } from '@aws-aws-lambda-ts-handlers-powertools/parameters/secrets';

const stripeKey = await getSecret(env.STRIPE_SECRET_NAME);
```

The function role must already have read access to the referenced secret.

## Logging & metrics

- `logger.addContext(context)` at the start of the handler;
  `logger.appendKeys({ orderId })` for correlation.
- Log an error once, at the boundary — not at every layer.
- Metrics only for business-meaningful numbers:

```ts
import { Metrics, MetricUnit } from '@aws-aws-lambda-ts-handlers-powertools/metrics';
const metrics = new Metrics({ namespace: 'MyApp', serviceName: 'orders' });

metrics.addMetric('OrderCreated', MetricUnit.Count, 1);
metrics.publishStoredMetrics();
```

Optional: `@aws-lambda-powertools/parser` offers Zod envelopes per event source
if you prefer validated events without hand-writing the JSON.parse step.

## Errors

- Small custom error classes only when a caller branches on them
  (`class OrderRejectedError extends Error {}`).
- Preserve causes: `throw new Error('enrich failed', { cause: err })`.
- The adapter maps errors to protocol (HTTP status, batch failure, rethrow);
  core logic just throws.

## Testing

Core logic gets plain unit tests with no AWS mocks — that's where most tests
live. Handlers get tests with constructed events and `aws-sdk-client-mock`.

```ts
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';

const ddbMock = mockClient(DynamoDBClient);
beforeEach(() => ddbMock.reset());

it('returns 400 on invalid body', async () => {
  const res = await handler({ body: '{"amount":-1}' } as APIGatewayProxyEventV2);
  expect(res).toMatchObject({ statusCode: 400 });
});

it('reports only the failing record', async () => {
  ddbMock.on(PutItemCommand).resolvesOnce({}).rejectsOnce(new Error('boom'));
  const res = await handler(eventWithTwoRecords, context);
  expect(res.batchItemFailures).toHaveLength(1);
});
```

## Checklist

- [ ] Handler file matches the project's configured entry path and exported handler name
- [ ] Handler is a thin adapter; business logic in `core/` with no Lambda types
- [ ] Env validated with Zod at module scope; clients created once and traced
- [ ] External input: `safeParse` → 400; internal events: `parse` and throw
- [ ] SQS: partial batch failures returned; async: errors propagate to retry/DLQ
- [ ] Side-effecting at-least-once handlers are idempotent
- [ ] Secrets fetched by name via Powertools Parameters; never in env values
- [ ] One structured error log at the boundary; metrics only for business events
- [ ] Core logic unit-tested; handler tested with events + `aws-sdk-client-mock`
- [ ] Formatting compact and matching the project's formatter