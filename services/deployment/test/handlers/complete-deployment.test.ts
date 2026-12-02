import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCompleteDeploymentHandler,
  type CodeBuildStateChangeEvent,
} from "../../src/handlers/complete-deployment.js";
import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { DeploymentRepository } from "../../src/repositories/deployment-repository.js";
import { makeDeployment, makePlan, NOW, putDeployment, putPlan } from "../helpers/fixtures.js";

function buildEvent(
  buildStatus: string,
  variables: Record<string, string> = {},
): CodeBuildStateChangeEvent {
  return {
    detail: {
      "build-status": buildStatus,
      "build-id": "arn:aws:codebuild:us-east-1:123456789012:build/deploy:1",
      "additional-information": {
        environment: {
          "environment-variables": Object.entries({
            ZERVERLESS_WORKSPACE_ID: "ws_1",
            ZERVERLESS_DEPLOYMENT_ID: "dep_1",
            ...variables,
          }).map(([name, value]) => ({ name, value })),
        },
        logs: { "deep-link": "https://console.aws.amazon.com/logs/deploy-1" },
      },
    },
  };
}

describe("complete-deployment handler", () => {
  let table: InMemoryTable;
  let changePlans: ChangePlanRepository;
  let deployments: DeploymentRepository;
  const logger = { info: vi.fn(), warn: vi.fn() };

  beforeEach(async () => {
    table = new InMemoryTable();
    changePlans = new ChangePlanRepository(table);
    deployments = new DeploymentRepository(table);
    await putPlan(table, makePlan({ deploymentId: "dep_1" }));
  });

  const handler = () =>
    createCompleteDeploymentHandler({ changePlans, deployments, logger, now: () => NOW });

  it("completes the Change Plan when the deploy and verification succeeded", async () => {
    await putDeployment(
      table,
      makeDeployment({ status: "succeeded", verificationStatus: "passed", completedAt: NOW }),
    );

    await handler()(buildEvent("SUCCEEDED"));

    expect(await changePlans.get("ws_1", "cp_1")).toMatchObject({
      status: "completed",
      completedAt: NOW,
    });
    expect(await deployments.get("ws_1", "dep_1")).toMatchObject({
      status: "succeeded",
      logsUrl: "https://console.aws.amazon.com/logs/deploy-1",
    });
  });

  it("fails the Change Plan with recovery guidance when verification failed", async () => {
    await putDeployment(table, makeDeployment({ status: "failed", verificationStatus: "failed" }));

    await handler()(buildEvent("FAILED"));

    const plan = await changePlans.get("ws_1", "cp_1");
    expect(plan).toMatchObject({ status: "failed", error: { reason: "verification-failed" } });
    expect(plan?.error?.recovery).toContain("CloudFormation");
    const deployment = await deployments.get("ws_1", "dep_1");
    expect(deployment?.status).toBe("failed");
    expect(deployment?.recoveryInformation).toContain("CloudFormation");
  });

  it("marks a deployment that never reported back as failed when the build times out", async () => {
    await putDeployment(table, makeDeployment({ status: "deploying" }));

    await handler()(buildEvent("TIMED_OUT"));

    expect(await deployments.get("ws_1", "dep_1")).toMatchObject({
      status: "failed",
      completedAt: NOW,
      error: { reason: "timed-out" },
    });
    expect(await changePlans.get("ws_1", "cp_1")).toMatchObject({ status: "failed" });
  });

  it("only updates the deployment for a redeploy of a completed plan", async () => {
    await putPlan(table, makePlan({ status: "completed", deploymentId: "dep_0" }));
    await putDeployment(table, makeDeployment({ trigger: "redeploy", status: "succeeded" }));

    await handler()(buildEvent("SUCCEEDED"));

    expect(await changePlans.get("ws_1", "cp_1")).toMatchObject({
      status: "completed",
      deploymentId: "dep_0",
    });
    expect(await deployments.get("ws_1", "dep_1")).toMatchObject({ status: "succeeded" });
  });

  it("ignores non-final build states and builds without Zerverless variables", async () => {
    await putDeployment(table, makeDeployment({ status: "deploying" }));

    await handler()(buildEvent("IN_PROGRESS"));
    await handler()({ detail: { "build-status": "FAILED" } });

    expect(await deployments.get("ws_1", "dep_1")).toMatchObject({ status: "deploying" });
    expect(await changePlans.get("ws_1", "cp_1")).toMatchObject({ status: "deploying" });
  });
});
