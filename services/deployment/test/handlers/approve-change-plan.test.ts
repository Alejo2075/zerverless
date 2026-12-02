import type { CodeBuildClient } from "@aws-sdk/client-codebuild";
import type { AwsConnection, ChangePlan, Deployment, Environment } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createApproveChangePlanHandler } from "../../src/handlers/approve-change-plan.js";
import { AwsConnectionReader } from "../../src/repositories/aws-connection-reader.js";
import { ChangePlanRepository } from "../../src/repositories/change-plan-repository.js";
import { DeploymentRepository } from "../../src/repositories/deployment-repository.js";
import { EnvironmentReader } from "../../src/repositories/environment-reader.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const now = new Date().toISOString();

function basePlan(overrides: Partial<ChangePlan> = {}): ChangePlan {
  return {
    id: "cp_1",
    workspaceId: "ws_1",
    projectId: "proj_1",
    environmentName: "dev",
    origin: "generation",
    originId: "proj_gen_1",
    status: "ready-for-review",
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
    validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("approve-change-plan handler", () => {
  let table: InMemoryTable;
  let codeBuildSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    codeBuildSend = vi.fn().mockResolvedValue({ build: { id: "build-1" } });

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: now,
    });

    const environment: Environment = {
      name: "dev",
      projectId: "proj_1",
      awsConnectionId: "conn_1",
      region: "us-east-1",
      status: "configured",
    } as Environment;
    await table.put({
      PK: "WORKSPACE#ws_1#ENVIRONMENT",
      SK: "PROJECT#proj_1#ENV#dev",
      ...environment,
    });

    const connection: AwsConnection = {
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
      createdAt: now,
      updatedAt: now,
    } as AwsConnection;
    await table.put({ PK: "WORKSPACE#ws_1#AWSCONNECTION", SK: "CONNECTION#conn_1", ...connection });
  });

  function buildHandler() {
    return createApproveChangePlanHandler({
      memberships: new MembershipReader(table),
      environments: new EnvironmentReader(table),
      connections: new AwsConnectionReader(table),
      changePlans: new ChangePlanRepository(table),
      deployments: new DeploymentRepository(table),
      codeBuild: { send: codeBuildSend } as unknown as CodeBuildClient,
      codeBuildProjectName: "zerverless-deployment-deploy-dev",
      tableName: "test-table",
    });
  }

  it("approves a ready-for-review plan and starts a deployment build", async () => {
    await table.put({ PK: "WORKSPACE#ws_1#CHANGEPLAN", SK: "CHANGEPLAN#cp_1", ...basePlan() });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", changePlanId: "cp_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body as string) as { changePlan: ChangePlan; deployment: Deployment };
    expect(body.changePlan.status).toBe("deploying");
    expect(body.changePlan.approvedBy).toBe("user_1");
    expect(body.deployment.status).toBe("starting");
    expect(body.deployment.runner.buildId).toBe("build-1");
    expect(body.deployment.trigger).toBe("approval");
    expect(body.changePlan.deploymentId).toBe(body.deployment.id);
    expect(codeBuildSend).toHaveBeenCalledTimes(1);
    const command = codeBuildSend.mock.calls[0]?.[0] as {
      input: { environmentVariablesOverride: Array<{ name: string; value: string }> };
    };
    const variables = Object.fromEntries(command.input.environmentVariablesOverride.map((v) => [v.name, v.value]));
    expect(variables).toMatchObject({ ZERVERLESS_WORKSPACE_ID: "ws_1", ZERVERLESS_DEPLOYMENT_ID: body.deployment.id });
  });

  it("refuses to approve a plan whose validation failed", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#CHANGEPLAN",
      SK: "CHANGEPLAN#cp_1",
      ...basePlan({
        validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: false, messages: ["Tests failed"] },
      }),
    });

    const response = await run(
      buildHandler(),
      makeAuthenticatedEvent({
        userId: "user_1",
        email: "a@example.com",
        pathParameters: { workspaceId: "ws_1", changePlanId: "cp_1" },
      }),
    );

    expect(response.statusCode).toBe(409);
    expect(JSON.parse(response.body as string)).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
    expect(codeBuildSend).not.toHaveBeenCalled();
  });

  it("rejects approving a plan that isn't ready-for-review", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#CHANGEPLAN",
      SK: "CHANGEPLAN#cp_1",
      ...basePlan({ status: "draft" }),
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1", changePlanId: "cp_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(409);
    expect(codeBuildSend).not.toHaveBeenCalled();
  });

  it("requires the admin role to approve a production Change Plan", async () => {
    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_2",
      workspaceId: "ws_1",
      userId: "user_2",
      role: "member",
      invitedBy: null,
      joinedAt: now,
    });
    await table.put({
      PK: "WORKSPACE#ws_1#CHANGEPLAN",
      SK: "CHANGEPLAN#cp_1",
      ...basePlan({ environmentName: "prod" }),
    });

    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_2",
      email: "b@example.com",
      pathParameters: { workspaceId: "ws_1", changePlanId: "cp_1" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(409);
    expect(codeBuildSend).not.toHaveBeenCalled();
  });
});
