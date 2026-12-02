import type { CodeBuildClient } from "@aws-sdk/client-codebuild";
import type { Deployment } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createListDeploymentsHandler } from "../../src/handlers/list-deployments.js";
import { createRedeployChangePlanHandler } from "../../src/handlers/redeploy-change-plan.js";
import { AwsConnectionReader } from "../../src/repositories/aws-connection-reader.js";
import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { DeploymentRepository } from "../../src/repositories/deployment-repository.js";
import { EnvironmentReader } from "../../src/repositories/environment-reader.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { makeDeployment, makePlan, NOW, putDeployment, putPlan } from "../helpers/fixtures.js";
import { run } from "../helpers/run.js";

async function seedWorkspace(table: InMemoryTable, role = "member") {
  await table.put({
    PK: "WORKSPACE#ws_1#MEMBERSHIP",
    SK: "USER#user_1",
    workspaceId: "ws_1",
    userId: "user_1",
    role,
    invitedBy: null,
    joinedAt: NOW,
  });
  for (const name of ["dev", "prod"]) {
    await table.put({
      PK: "WORKSPACE#ws_1#ENVIRONMENT",
      SK: `PROJECT#proj_1#ENV#${name}`,
      name,
      projectId: "proj_1",
      awsConnectionId: "conn_1",
      region: "us-east-1",
      status: "configured",
    });
  }
  await table.put({
    PK: "WORKSPACE#ws_1#AWSCONNECTION",
    SK: "CONNECTION#conn_1",
    id: "conn_1",
    workspaceId: "ws_1",
    awsAccountId: "111111111111",
    displayName: "Test account",
    createdBy: "user_1",
    status: "connected",
    readRoleArn: "arn:aws:iam::111111111111:role/ZerverlessReadRole-abc",
    deploymentRoleArn: "arn:aws:iam::111111111111:role/ZerverlessDeploymentRole-abc",
    externalId: "ext-1",
    connectionSuffix: "abc",
    templateVersion: 1,
    bootstrapQualifier: "hnb659fds",
    costExplorerEnabled: false,
    allowedRegions: ["us-east-1"],
    createdAt: NOW,
    updatedAt: NOW,
  });
}

const event = (
  pathParameters: Record<string, string>,
  queryStringParameters?: Record<string, string>,
) =>
  makeAuthenticatedEvent({
    userId: "user_1",
    email: "a@example.com",
    pathParameters,
    queryStringParameters,
  });

describe("redeploy-change-plan handler", () => {
  let table: InMemoryTable;
  let codeBuildSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    codeBuildSend = vi.fn().mockResolvedValue({ build: { id: "build-2" } });
    await seedWorkspace(table);
  });

  const handler = () =>
    createRedeployChangePlanHandler({
      memberships: new MembershipReader(table),
      environments: new EnvironmentReader(table),
      connections: new AwsConnectionReader(table),
      changePlans: new ChangePlanRepository(table),
      deployments: new DeploymentRepository(table),
      codeBuild: { send: codeBuildSend } as unknown as CodeBuildClient,
      codeBuildProjectName: "zerverless-deployment-deploy-dev",
      tableName: "test-table",
    });

  it("starts a redeploy of a completed plan without changing the plan", async () => {
    await putPlan(table, makePlan({ status: "completed", deploymentId: "dep_0" }));
    await putDeployment(table, makeDeployment({ id: "dep_0", status: "succeeded" }));

    const response = await run(handler(), event({ workspaceId: "ws_1", changePlanId: "cp_1" }));

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { deployment: Deployment };
    expect(body.deployment).toMatchObject({
      trigger: "redeploy",
      status: "starting",
      changePlanId: "cp_1",
    });
    expect(codeBuildSend).toHaveBeenCalledTimes(1);
    expect(await new ChangePlanRepository(table).get("ws_1", "cp_1")).toMatchObject({
      status: "completed",
      deploymentId: "dep_0",
    });
  });

  it("refuses to redeploy a plan that didn't complete", async () => {
    await putPlan(table, makePlan({ status: "failed" }));

    const response = await run(handler(), event({ workspaceId: "ws_1", changePlanId: "cp_1" }));

    expect(response.statusCode).toBe(409);
    expect(codeBuildSend).not.toHaveBeenCalled();
  });

  it("refuses while another deployment is running in the same environment", async () => {
    await putPlan(table, makePlan({ status: "completed" }));
    await putDeployment(
      table,
      makeDeployment({ id: "dep_9", changePlanId: "cp_9", status: "deploying" }),
    );

    const response = await run(handler(), event({ workspaceId: "ws_1", changePlanId: "cp_1" }));

    expect(response.statusCode).toBe(409);
    expect(JSON.parse(response.body as string)).toMatchObject({
      error: { code: "DEPLOYMENT_IN_PROGRESS" },
    });
  });

  it("requires admin to redeploy to production", async () => {
    await putPlan(table, makePlan({ status: "completed", environmentName: "prod" }));

    const response = await run(handler(), event({ workspaceId: "ws_1", changePlanId: "cp_1" }));

    expect(response.statusCode).toBe(409);
    expect(JSON.parse(response.body as string)).toMatchObject({
      error: { code: "INSUFFICIENT_APPROVAL_ROLE" },
    });
  });
});

describe("list-deployments handler", () => {
  it("returns the filtered history, newest first", async () => {
    const table = new InMemoryTable();
    await seedWorkspace(table, "viewer");
    await putDeployment(
      table,
      makeDeployment({ id: "dep_a", startedAt: "2026-12-01T00:00:00.000Z", status: "succeeded" }),
    );
    await putDeployment(
      table,
      makeDeployment({ id: "dep_b", startedAt: "2026-12-02T00:00:00.000Z", status: "failed" }),
    );
    await putDeployment(
      table,
      makeDeployment({ id: "dep_c", environmentName: "prod", status: "succeeded" }),
    );

    const handler = createListDeploymentsHandler({
      memberships: new MembershipReader(table),
      deployments: new DeploymentRepository(table),
    });
    const response = await run(
      handler,
      event({ workspaceId: "ws_1" }, { projectId: "proj_1", environmentName: "dev" }),
    );

    const body = JSON.parse(response.body as string) as { deployments: Deployment[] };
    expect(body.deployments.map((d) => d.id)).toEqual(["dep_b", "dep_a"]);
  });
});
