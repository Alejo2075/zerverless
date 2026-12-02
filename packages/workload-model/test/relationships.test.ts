import { describe, expect, it } from "vitest";

import { lambdaToWorkloadResources, sqsToWorkloadResources } from "../src/mappers.js";
import type { RawCollectionResult } from "../src/raw.js";
import { buildRelationships } from "../src/relationships.js";

describe("buildRelationships", () => {
  it("links a queue to the Lambda that consumes it", () => {
    const queueArn = "arn:aws:sqs:eu-west-1:123456789012:jobs";
    const lambdaArn = "arn:aws:lambda:eu-west-1:123456789012:function:process-job";

    const queues = sqsToWorkloadResources([
      {
        arn: queueArn,
        queueName: "jobs",
        region: "eu-west-1",
        accountId: "123456789012",
        tags: {},
        consumerLambdaArns: [lambdaArn],
      },
    ]);
    const lambdas = lambdaToWorkloadResources([
      {
        arn: lambdaArn,
        name: "process-job",
        region: "eu-west-1",
        accountId: "123456789012",
        tags: {},
        eventSourceArns: [queueArn],
      },
    ]);

    const raw: RawCollectionResult[] = [
      {
        service: "sqs",
        resources: [
          {
            arn: queueArn,
            queueName: "jobs",
            region: "eu-west-1",
            accountId: "123456789012",
            tags: {},
            consumerLambdaArns: [lambdaArn],
          },
        ],
      },
      {
        service: "lambda",
        resources: [
          {
            arn: lambdaArn,
            name: "process-job",
            region: "eu-west-1",
            accountId: "123456789012",
            tags: {},
            eventSourceArns: [queueArn],
          },
        ],
      },
    ];

    const relationships = buildRelationships([...queues, ...lambdas], raw);

    expect(relationships).toHaveLength(1);
    expect(relationships[0]).toMatchObject({ kind: "triggers" });
  });

  it("skips a reference to a resource that was not collected, rather than guessing", () => {
    const raw: RawCollectionResult[] = [
      {
        service: "sqs",
        resources: [
          {
            arn: "arn:aws:sqs:eu-west-1:123456789012:jobs",
            queueName: "jobs",
            region: "eu-west-1",
            accountId: "123456789012",
            tags: {},
            consumerLambdaArns: ["arn:aws:lambda:eu-west-1:123456789012:function:missing"],
          },
        ],
      },
    ];
    const queues = sqsToWorkloadResources([
      {
        arn: "arn:aws:sqs:eu-west-1:123456789012:jobs",
        queueName: "jobs",
        region: "eu-west-1",
        accountId: "123456789012",
        tags: {},
        consumerLambdaArns: ["arn:aws:lambda:eu-west-1:123456789012:function:missing"],
      },
    ]);

    expect(buildRelationships(queues, raw)).toHaveLength(0);
  });

  it("skips a service whose collection failed", () => {
    const raw: RawCollectionResult[] = [{ service: "sqs", resources: [], error: "throttled" }];
    expect(buildRelationships([], raw)).toHaveLength(0);
  });
});
