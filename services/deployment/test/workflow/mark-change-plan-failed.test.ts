import type { ChangePlan } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { createMarkChangePlanFailedHandler } from "../../src/workflow/mark-change-plan-failed.js";

const now = new Date().toISOString();

describe("mark-change-plan-failed workflow handler", () => {
  let table: InMemoryTable;

  beforeEach(async () => {
    table = new InMemoryTable();
    const plan: ChangePlan = {
      id: "cp_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      origin: "generation",
      originId: "proj_gen_1",
      status: "validating",
      title: "Deploy",
      summary: "",
      s3Bucket: "artifacts-bucket",
      s3Prefix: "cp_1/",
      applicationCodeChanges: [],
      cdkChanges: [],
      configurationChanges: [],
      iamChanges: [],
      affectedResources: [],
      infrastructureDiff: [],
      estimatedAwsCostImpact: "",
      estimatedUsage: "",
      deploymentSteps: [],
      verificationSteps: [],
      rollbackInformation: "",
      requestedBy: "user_1",
      createdAt: now,
      updatedAt: now,
    };
    await table.put({ PK: "WORKSPACE#ws_1#CHANGEPLAN", SK: "CHANGEPLAN#cp_1", ...plan });
  });

  it("marks the plan failed with the workflow's error", async () => {
    const handler = createMarkChangePlanFailedHandler({ changePlans: new ChangePlanRepository(table) });

    await handler({ changePlanId: "cp_1", workspaceId: "ws_1", workflowError: { Error: "CodeBuild failed" } });

    const plan = await new ChangePlanRepository(table).get("ws_1", "cp_1");
    expect(plan?.status).toBe("failed");
    expect(plan?.error?.message).toBe("CodeBuild failed");
  });

  it("is a no-op once the plan already reached a terminal-ish state", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#CHANGEPLAN",
      SK: "CHANGEPLAN#cp_1",
      id: "cp_1",
      workspaceId: "ws_1",
      status: "ready-for-review",
    });
    const handler = createMarkChangePlanFailedHandler({ changePlans: new ChangePlanRepository(table) });

    await handler({ changePlanId: "cp_1", workspaceId: "ws_1" });

    const plan = await new ChangePlanRepository(table).get("ws_1", "cp_1");
    expect(plan?.status).toBe("ready-for-review");
  });
});
