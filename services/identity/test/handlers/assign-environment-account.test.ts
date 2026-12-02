import { awsConnectionKey } from "@zerverless/aws";
import type { EnvironmentResponse } from "@zerverless/contracts";
import type { AwsConnection } from "@zerverless/domain";
import { withErrorHandling } from "@zerverless/http";
import { InMemoryTable, makeAwsConnection, makeMembership, makeProject } from "@zerverless/testing";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { beforeEach, describe, expect, it } from "vitest";

import { createAssignEnvironmentAccountHandler } from "../../src/handlers/assign-environment-account.js";
import { AwsConnectionReader } from "../../src/repositories/aws-connection-reader.js";
import { EnvironmentRepository } from "../../src/repositories/environment-repository.js";
import { MembershipRepository } from "../../src/repositories/membership-repository.js";
import { ProjectRepository } from "../../src/repositories/project-repository.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";

let table: InMemoryTable;
let environments: EnvironmentRepository;
let connections: AwsConnectionReader;

const handler = () =>
  withErrorHandling(
    "services/identity",
    { error: () => undefined },
    createAssignEnvironmentAccountHandler({
      memberships: new MembershipRepository(table),
      projects: new ProjectRepository(table),
      environments,
      connections,
    }),
  );

const event = (options: {
  environmentName?: string;
  body?: unknown;
}): APIGatewayProxyEventV2WithJWTAuthorizer =>
  makeAuthenticatedEvent({
    userId: "user_1",
    email: "a@example.com",
    pathParameters: {
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: options.environmentName ?? "prod",
    },
    body: options.body,
  });

const seedConnection = async (overrides: Partial<AwsConnection> = {}) => {
  const connection = makeAwsConnection({
    workspaceId: "ws_1",
    allowedRegions: ["eu-west-1"],
    status: "connected",
    ...overrides,
  });
  await table.put({ ...connection, ...awsConnectionKey(connection.workspaceId, connection.id) });
  return connection;
};

beforeEach(async () => {
  table = new InMemoryTable();
  environments = new EnvironmentRepository(table);
  connections = new AwsConnectionReader(table);

  await new MembershipRepository(table).create(
    makeMembership({ workspaceId: "ws_1", userId: "user_1", role: "admin" }),
  );
  await new ProjectRepository(table).create(makeProject({ id: "proj_1", workspaceId: "ws_1" }));
  await environments.create({
    projectId: "proj_1",
    workspaceId: "ws_1",
    name: "prod",
    status: "unconfigured",
    createdAt: new Date().toISOString(),
  });
});

describe("createAssignEnvironmentAccountHandler", () => {
  it("configures the environment with the connection and region", async () => {
    const connection = await seedConnection();

    const result = await handler()(
      event({ body: { awsConnectionId: connection.id, region: "eu-west-1" } }),
    );

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body as string) as EnvironmentResponse;
    expect(body).toMatchObject({
      name: "prod",
      status: "configured",
      awsConnectionId: connection.id,
      region: "eu-west-1",
    });

    const stored = await environments.get("ws_1", "proj_1", "prod");
    expect(stored?.status).toBe("configured");
  });

  it("accepts a degraded connection, since read-only work is still possible", async () => {
    const connection = await seedConnection({ status: "degraded" });

    const result = await handler()(
      event({ body: { awsConnectionId: connection.id, region: "eu-west-1" } }),
    );
    expect(result.statusCode).toBe(200);
  });

  it("refuses a connection that has not validated successfully", async () => {
    const connection = await seedConnection({ status: "pending" });

    const result = await handler()(
      event({ body: { awsConnectionId: connection.id, region: "eu-west-1" } }),
    );
    expect(result.statusCode).toBe(409);
    expect(result.body).toContain("CONNECTION_NOT_USABLE");
  });

  it("refuses a region the connection does not cover", async () => {
    const connection = await seedConnection();

    const result = await handler()(
      event({ body: { awsConnectionId: connection.id, region: "us-east-1" } }),
    );
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("REGION_NOT_ALLOWED");
  });

  it("cannot borrow a connection from another workspace", async () => {
    const foreign = makeAwsConnection({ workspaceId: "ws_other", status: "connected" });
    await table.put({ ...foreign, ...awsConnectionKey(foreign.workspaceId, foreign.id) });

    const result = await handler()(
      event({ body: { awsConnectionId: foreign.id, region: "eu-west-1" } }),
    );
    expect(result.statusCode).toBe(404);
  });

  it("rejects an environment name outside dev/prod", async () => {
    const connection = await seedConnection();

    const result = await handler()(
      event({
        environmentName: "staging",
        body: { awsConnectionId: connection.id, region: "eu-west-1" },
      }),
    );
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("UNKNOWN_ENVIRONMENT");
  });

  it("requires the admin role", async () => {
    await new MembershipRepository(table).create(
      makeMembership({ workspaceId: "ws_1", userId: "user_2", role: "member" }),
    );
    const connection = await seedConnection();

    const result = await handler()(
      makeAuthenticatedEvent({
        userId: "user_2",
        email: "b@example.com",
        pathParameters: { workspaceId: "ws_1", projectId: "proj_1", environmentName: "prod" },
        body: { awsConnectionId: connection.id, region: "eu-west-1" },
      }),
    );
    expect(result.statusCode).toBe(403);
  });
});
