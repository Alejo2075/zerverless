import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import type { createEventBridgeClient, createS3Client } from "@zerverless/aws";
import type { Finding } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createGenerateCorrectionHandler } from "../../src/handlers/generate-correction.js";
import { FindingRepository } from "../../src/repositories/finding-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const now = new Date().toISOString();

describe("generate-correction handler", () => {
  let table: InMemoryTable;
  let bedrockSend: ReturnType<typeof vi.fn>;
  let s3Send: ReturnType<typeof vi.fn>;
  let eventBridgeSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    bedrockSend = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            {
              toolUse: {
                input: { summary: "Reduce memory", files: [{ path: "lib/stack.ts", content: "// fixed" }] },
              },
            },
          ],
        },
      },
    });
    s3Send = vi.fn().mockResolvedValue({});
    eventBridgeSend = vi.fn().mockResolvedValue({});

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "member",
      invitedBy: null,
      joinedAt: now,
    });

    const finding: Finding = {
      id: "finding_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      source: "optimize",
      type: "opportunity",
      category: "cost",
      severity: "low",
      confidence: "medium",
      evidence: [],
      impact: "~$3/mo",
      explanation: "Lambda is over-provisioned.",
      recommendation: "Reduce memory to 256MB.",
      relatedResources: ["arn:aws:lambda:us-east-1:111111111111:function:big-fn"],
      relatedFindingIds: [],
      status: "open",
      checkId: "lambda-over-provisioned-memory",
      checkVersion: "1.0.0",
      createdAt: now,
      updatedAt: now,
    };
    await table.put({
      PK: "WORKSPACE#ws_1#FINDING#PROJECT#proj_1#ENV#prod",
      SK: "FINDING#finding_1",
      ...finding,
    });
  });

  it("generates a correction and publishes OptimizationCorrectionGenerated without deploying anything itself", async () => {
    const handler = createGenerateCorrectionHandler({
      memberships: new MembershipReader(table),
      findings: new FindingRepository(table),
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      s3: { send: s3Send } as unknown as ReturnType<typeof createS3Client>,
      evidenceBucketName: "test-evidence-bucket",
      eventBus: { send: eventBridgeSend } as unknown as ReturnType<typeof createEventBridgeClient>,
      eventBusName: "test-bus",
    });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", findingId: "finding_1" },
      queryStringParameters: { projectId: "proj_1", environmentName: "prod" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { finding: Finding };
    expect(body.finding.status).toBe("correction-proposed");
    expect(eventBridgeSend).toHaveBeenCalledTimes(1);
    expect(s3Send).toHaveBeenCalledTimes(1);

    // No CodeBuild client is even constructed in this handler — the only
    // capability it has is publish-event and S3-write (ADR 034).
    const persisted = await new FindingRepository(table).get("ws_1", "proj_1", "prod", "finding_1");
    expect(persisted?.status).toBe("correction-proposed");
  });

  it("rejects generating a correction for a finding that already has one", async () => {
    const finding = await new FindingRepository(table).get("ws_1", "proj_1", "prod", "finding_1");
    await new FindingRepository(table).save({ ...finding!, changePlanId: "cp_existing" });

    const handler = createGenerateCorrectionHandler({
      memberships: new MembershipReader(table),
      findings: new FindingRepository(table),
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      s3: { send: s3Send } as unknown as ReturnType<typeof createS3Client>,
      evidenceBucketName: "test-evidence-bucket",
      eventBus: { send: eventBridgeSend } as unknown as ReturnType<typeof createEventBridgeClient>,
      eventBusName: "test-bus",
    });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", findingId: "finding_1" },
      queryStringParameters: { projectId: "proj_1", environmentName: "prod" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(409);
    expect(eventBridgeSend).not.toHaveBeenCalled();
  });
});
