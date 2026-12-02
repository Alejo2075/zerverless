import type { SFNClient } from "@aws-sdk/client-sfn";
import type { Discovery } from "@zerverless/domain";
import { InMemoryTable } from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStartDiscoveryHandler } from "../../src/handlers/start-discovery.js";
import { AwsConnectionReader } from "../../src/repositories/aws-connection-reader.js";
import { DiscoveryRepository } from "../../src/repositories/discovery-repository.js";
import { EnvironmentReader } from "../../src/repositories/environment-reader.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

describe("start-discovery handler", () => {
  let table: InMemoryTable;
  let sfnSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    table = new InMemoryTable();
    sfnSend = vi.fn().mockResolvedValue({});

    await table.put({
      PK: "WORKSPACE#ws_1#MEMBERSHIP",
      SK: "USER#user_1",
      workspaceId: "ws_1",
      userId: "user_1",
      role: "admin",
      invitedBy: null,
      joinedAt: new Date().toISOString(),
    });
    await table.put({
      PK: "WORKSPACE#ws_1#ENVIRONMENT",
      SK: "PROJECT#proj_1#ENV#dev",
      projectId: "proj_1",
      workspaceId: "ws_1",
      name: "dev",
      status: "configured",
      awsConnectionId: "conn_1",
      region: "eu-west-1",
      createdAt: new Date().toISOString(),
    });
    await table.put({
      PK: "WORKSPACE#ws_1#AWSCONNECTION",
      SK: "CONNECTION#conn_1",
      id: "conn_1",
      workspaceId: "ws_1",
      awsAccountId: "123456789012",
      displayName: "Prod",
      readRoleArn: "arn:aws:iam::123456789012:role/ZerverlessReadRole-abc",
      externalId: "ext-1",
      connectionSuffix: "abc",
      templateVersion: 1,
      bootstrapQualifier: "hnb659fds",
      costExplorerEnabled: false,
      allowedRegions: ["eu-west-1"],
      status: "connected",
      createdAt: new Date().toISOString(),
      createdBy: "user_1",
    });
  });

  function buildHandler() {
    return createStartDiscoveryHandler({
      memberships: new MembershipReader(table),
      environments: new EnvironmentReader(table),
      connections: new AwsConnectionReader(table),
      discoveries: new DiscoveryRepository(table),
      sfn: { send: sfnSend } as unknown as SFNClient,
      stateMachineArn: "arn:aws:states:eu-west-1:111111111111:stateMachine:test",
    });
  }

  it("starts a Step Functions execution and returns 202 with the discovery record", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "dev" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body as string) as { discovery: Discovery };
    expect(body.discovery.status).toBe("requested");
    expect(body.discovery.awsConnectionId).toBe("conn_1");
    expect(sfnSend).toHaveBeenCalledTimes(1);
  });

  it("rejects when the environment has no AWS account connected", async () => {
    const handler = buildHandler();
    const event = makeAuthenticatedEvent({
      userId: "user_1",
      email: "a@example.com",
      pathParameters: { workspaceId: "ws_1" },
      body: { projectId: "proj_1", environmentName: "prod" },
    });

    const response = await run(handler, event);

    expect(response.statusCode).toBe(400);
    expect(sfnSend).not.toHaveBeenCalled();
  });
});
