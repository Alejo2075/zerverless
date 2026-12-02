import { describe, expect, it } from "vitest";

import { lambdaOverProvisionedMemoryCheck } from "../src/checks/lambda-over-provisioned-memory.js";

import type { WorkloadResource } from "@zerverless/workload-model";

function makeLambdaResource(memorySize: number): WorkloadResource {
  return {
    id: "res_1",
    arn: "arn:aws:lambda:us-east-1:111111111111:function:my-fn",
    service: "lambda",
    type: "function",
    name: "my-fn",
    region: "us-east-1",
    accountId: "111111111111",
    tags: {},
    configuration: { memorySize, runtime: "nodejs22.x", timeoutSeconds: 10 },
    associationStatus: "associated",
  };
}

describe("lambdaOverProvisionedMemoryCheck", () => {
  it("flags a function at or above the memory threshold", () => {
    const findings = lambdaOverProvisionedMemoryCheck.detect({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      resources: [makeLambdaResource(2048)],
    });

    expect(findings).toHaveLength(1);
    expect(findings[0]?.category).toBe("cost");
    expect(findings[0]?.checkId).toBe("lambda-over-provisioned-memory");
  });

  it("does not flag a function below the threshold", () => {
    const findings = lambdaOverProvisionedMemoryCheck.detect({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      resources: [makeLambdaResource(256)],
    });

    expect(findings).toHaveLength(0);
  });

  it("ignores non-Lambda resources", () => {
    const findings = lambdaOverProvisionedMemoryCheck.detect({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      resources: [{ ...makeLambdaResource(2048), service: "sqs" }],
    });

    expect(findings).toHaveLength(0);
  });
});
