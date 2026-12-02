import type { WorkloadModel } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { createRunOptimizationScanHandler } from "../../src/handlers/run-optimization-scan.js";
import { FindingRepository } from "../../src/repositories/finding-repository.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { WorkloadModelReader } from "../../src/repositories/workload-model-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const now = new Date().toISOString();

describe("run-optimization-scan handler", () => {
  let table: InMemoryTable;

  beforeEach(async () => {
    table = new InMemoryTable();
    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });

    const model: WorkloadModel = {
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      id: "wm_1",
      status: "ready",
      lastDiscoveryId: "disc_1",
      createdAt: now,
      resources: [
        {
          id: "res_1",
          arn: "arn:aws:lambda:us-east-1:111111111111:function:big-fn",
          service: "lambda",
          type: "function",
          name: "big-fn",
          region: "us-east-1",
          accountId: "111111111111",
          tags: {},
          configuration: { memorySize: 2048, runtime: "nodejs22.x", timeoutSeconds: 30 },
          associationStatus: "associated",
        },
      ],
      relationships: [],
      updatedAt: now,
    };
    await table.put({
      PK: "WORKSPACE#ws_1#WORKLOADMODEL",
      SK: "PROJECT#proj_1#ENV#prod",
      ...model,
    });
  });

  it("runs every check and persists any Findings produced", async () => {
    const handler = createRunOptimizationScanHandler({
      memberships: new MembershipReader(table),
      workloadModels: new WorkloadModelReader(table),
      findings: new FindingRepository(table),
    });
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "prod" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { findings: { checkId?: string }[] };
    expect(body.findings.some((f) => f.checkId === "lambda-over-provisioned-memory")).toBe(true);

    const persisted = await new FindingRepository(table).listForProjectEnvironment("ws_1", "proj_1", "prod");
    expect(persisted.length).toBe(body.findings.length);
  });
});
