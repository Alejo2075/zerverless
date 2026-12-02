import type { ChangePlan } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { createMarkChangePlanReadyForReviewHandler } from "../../src/workflow/mark-change-plan-ready-for-review.js";

const now = new Date().toISOString();

describe("mark-change-plan-ready-for-review workflow handler", () => {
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

  it("marks a validating plan ready-for-review and persists the validation result", async () => {
    const handler = createMarkChangePlanReadyForReviewHandler({ changePlans: new ChangePlanRepository(table) });

    const result = await handler({
      changePlanId: "cp_1",
      workspaceId: "ws_1",
      validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: ["All checks passed."] },
    });

    expect(result.status).toBe("ready-for-review");

    const plan = await new ChangePlanRepository(table).get("ws_1", "cp_1");
    expect(plan?.status).toBe("ready-for-review");
    expect(plan?.validation?.cdkSynthPassed).toBe(true);
  });
});
