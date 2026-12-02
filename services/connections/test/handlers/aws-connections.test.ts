import { environmentKey } from "@zerverless/aws";
import type { AwsConnectionSetupResponse } from "@zerverless/contracts";
import { CURRENT_TEMPLATE_VERSION } from "@zerverless/domain";
import {
  InMemoryTable,
  makeAwsConnection,
  makeEnvironment,
  makeMembership,
} from "@zerverless/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCreateAwsConnectionHandler } from "../../src/handlers/create-aws-connection.js";
import { createDeleteAwsConnectionHandler } from "../../src/handlers/delete-aws-connection.js";
import { createGetAwsConnectionHandler } from "../../src/handlers/get-aws-connection.js";
import { createListAwsConnectionsHandler } from "../../src/handlers/list-aws-connections.js";
import { createUpdateAwsConnectionHandler } from "../../src/handlers/update-aws-connection.js";
import { createValidateAwsConnectionHandler } from "../../src/handlers/validate-aws-connection.js";
import type { LaunchContext } from "../../src/http/connection-view.js";
import { AwsConnectionRepository } from "../../src/repositories/aws-connection-repository.js";
import { EnvironmentReader } from "../../src/repositories/environment-reader.js";
import { MembershipReader } from "../../src/repositories/membership-reader.js";
import type { AssumeOutcome, ConnectionProbe } from "../../src/validation/probe.js";
import { makeAuthenticatedEvent } from "../helpers/event.js";
import { run } from "../helpers/run.js";

const LAUNCH: LaunchContext = {
  zerverlessAccountId: "111111111111",
  zerverlessStage: "dev",
  templateBaseUrl: "https://example.test",
  templateFileName: "aws-connect-v1.json",
};

const CREDENTIALS = {
  accessKeyId: "ASIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMIsecret",
  sessionToken: "FQoGZXIvYXdzEBYaDsessiontoken",
};

let table: InMemoryTable;
let connections: AwsConnectionRepository;
let memberships: MembershipReader;

const seedMembership = async (role: "owner" | "admin" | "member") => {
  await table.put({
    ...makeMembership({ workspaceId: "ws_1", userId: "user_1", role }),
    ...{ PK: "WORKSPACE#ws_1#MEMBERSHIP", SK: "USER#user_1" },
  });
};

const event = (options: { body?: unknown; connectionId?: string } = {}) =>
  makeAuthenticatedEvent({
    userId: "user_1",
    email: "a@example.com",
    pathParameters: {
      workspaceId: "ws_1",
      ...(options.connectionId ? { connectionId: options.connectionId } : {}),
    },
    body: options.body,
  });

const parse = <T>(body: string | undefined) => JSON.parse(body ?? "{}") as T;

beforeEach(() => {
  table = new InMemoryTable();
  connections = new AwsConnectionRepository(table);
  memberships = new MembershipReader(table);
});

describe("create", () => {
  const handler = () =>
    createCreateAwsConnectionHandler({ memberships, connections, launch: LAUNCH });

  const validBody = {
    displayName: "Production",
    awsAccountId: "123456789012",
    allowedRegions: ["eu-west-1"],
  };

  it("creates a pending connection with a generated external ID and launch URL", async () => {
    await seedMembership("admin");

    const result = await run(handler(), event({ body: validBody }));
    expect(result.statusCode).toBe(201);

    const body = parse<AwsConnectionSetupResponse>(result.body);
    expect(body.connection.status).toBe("pending");
    expect(body.connection.templateVersion).toBe(CURRENT_TEMPLATE_VERSION);
    expect(body.launchStackUrl).toContain("cloudformation");
    expect(body.launchStackUrl).toContain("param_ExternalId=");
    expect(body.expectedReadRoleArn).toContain(
      "arn:aws:iam::123456789012:role/ZerverlessReadRole-",
    );
  });

  it("generates an external ID the caller cannot influence", async () => {
    await seedMembership("admin");

    const first = parse<AwsConnectionSetupResponse>(
      (await run(handler(), event({ body: { ...validBody, externalId: "attacker-chosen" } }))).body,
    );
    const second = parse<AwsConnectionSetupResponse>(
      (await handler()(event({ body: { ...validBody, awsAccountId: "210987654321" } }))).body,
    );

    expect(first.connection.externalId).not.toBe("attacker-chosen");
    expect(first.connection.externalId).not.toBe(second.connection.externalId);
    expect((first.connection.externalId ?? "").length).toBeGreaterThanOrEqual(32);
  });

  it("starts with no deployment role, so read-only adoption is the default", async () => {
    await seedMembership("admin");
    const body = parse<AwsConnectionSetupResponse>(
      (await run(handler(), event({ body: validBody }))).body,
    );
    expect(body.connection.deploymentRoleArn).toBeUndefined();
  });

  it("rejects a second connection to the same account in the same workspace", async () => {
    await seedMembership("admin");
    await run(handler(), event({ body: validBody }));

    const result = await run(handler(), event({ body: validBody }));
    expect(result.statusCode).toBe(409);
    expect(result.body).toContain("ACCOUNT_ALREADY_CONNECTED");
  });

  it("allows a different workspace to connect the same AWS account", async () => {
    await seedMembership("admin");
    await connections.create(
      makeAwsConnection({ workspaceId: "ws_other", awsAccountId: "123456789012" }),
    );

    expect((await run(handler(), event({ body: validBody }))).statusCode).toBe(201);
  });

  it("refuses a member without the admin role", async () => {
    await seedMembership("member");
    const result = await run(handler(), event({ body: validBody }));
    expect(result.statusCode).toBe(403);
  });

  it("refuses someone who is not a member of the workspace at all", async () => {
    const result = await run(handler(), event({ body: validBody }));
    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("NOT_A_MEMBER");
  });
});

describe("read", () => {
  it("hides the external ID from non-admin members", async () => {
    await seedMembership("member");
    const connection = makeAwsConnection({ workspaceId: "ws_1" });
    await connections.create(connection);

    const listed = parse<{ connections: { externalId?: string }[] }>(
      (await run(createListAwsConnectionsHandler({ memberships, connections }), event())).body,
    );
    expect(listed.connections[0]?.externalId).toBeUndefined();
  });

  it("shows the external ID to an admin, who needs it to re-launch the stack", async () => {
    await seedMembership("admin");
    await connections.create(makeAwsConnection({ workspaceId: "ws_1", externalId: "secret-xyz" }));

    const listed = parse<{ connections: { externalId?: string }[] }>(
      (await run(createListAwsConnectionsHandler({ memberships, connections }), event())).body,
    );
    expect(listed.connections[0]?.externalId).toBe("secret-xyz");
  });

  it("omits revoked connections from the list", async () => {
    await seedMembership("admin");
    await connections.create(makeAwsConnection({ workspaceId: "ws_1", status: "revoked" }));

    const listed = parse<{ connections: unknown[] }>(
      (await run(createListAwsConnectionsHandler({ memberships, connections }), event())).body,
    );
    expect(listed.connections).toHaveLength(0);
  });

  it("never returns a connection belonging to another workspace", async () => {
    await seedMembership("admin");
    const other = makeAwsConnection({ workspaceId: "ws_other" });
    await connections.create(other);

    const result = await run(
      createGetAwsConnectionHandler({
        memberships,
        connections,
        launch: LAUNCH,
      }),
      event({ connectionId: other.id }),
    );

    expect(result.statusCode).toBe(404);
  });

  it("still offers the launch URL for an existing connection, since remediation needs it", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1", status: "failed" });
    await connections.create(connection);

    const body = parse<AwsConnectionSetupResponse>(
      (
        await run(
          createGetAwsConnectionHandler({ memberships, connections, launch: LAUNCH }),
          event({ connectionId: connection.id }),
        )
      ).body,
    );
    expect(body.launchStackUrl).toContain(connection.connectionSuffix);
  });
});

describe("update", () => {
  const handler = () =>
    createUpdateAwsConnectionHandler({ memberships, connections, launch: LAUNCH });

  it("accepts a role ARN created by the Zerverless template", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1", deploymentRoleArn: undefined });
    await connections.create(connection);

    const result = await run(
      handler(),
      event({
        connectionId: connection.id,
        body: {
          deploymentRoleArn: `arn:aws:iam::${connection.awsAccountId}:role/ZerverlessDeploymentRole-x`,
        },
      }),
    );

    expect(result.statusCode).toBe(200);
    expect(parse<AwsConnectionSetupResponse>(result.body).connection.deploymentRoleArn).toContain(
      "ZerverlessDeploymentRole-x",
    );
  });

  it("rejects an arbitrary role ARN, so a pasted value cannot redirect us", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1" });
    await connections.create(connection);

    const result = await run(
      handler(),
      event({
        connectionId: connection.id,
        body: { readRoleArn: `arn:aws:iam::${connection.awsAccountId}:role/OrganizationAdmin` },
      }),
    );
    expect(result.statusCode).toBe(409);
    expect(result.body).toContain("UNEXPECTED_ROLE_NAME");
  });

  it("rejects a role from a different AWS account than the connection", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1" });
    await connections.create(connection);

    const result = await run(
      handler(),
      event({
        connectionId: connection.id,
        body: { readRoleArn: "arn:aws:iam::999999999999:role/ZerverlessReadRole-x" },
      }),
    );
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("ROLE_ACCOUNT_MISMATCH");
  });

  it("invalidates a previous validation when the roles change", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({
      workspaceId: "ws_1",
      status: "connected",
      lastValidatedAt: "2026-01-01T00:00:00.000Z",
    });
    await connections.create(connection);

    await run(
      handler(),
      event({
        connectionId: connection.id,
        body: {
          readRoleArn: `arn:aws:iam::${connection.awsAccountId}:role/ZerverlessReadRole-changed`,
        },
      }),
    );

    const stored = await connections.get("ws_1", connection.id);
    expect(stored?.status).toBe("pending");
    expect(stored?.lastValidatedAt).toBeUndefined();
  });

  it("keeps the validated status when only the display name changes", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1", status: "connected" });
    await connections.create(connection);

    await run(handler(), event({ connectionId: connection.id, body: { displayName: "Renamed" } }));

    const stored = await connections.get("ws_1", connection.id);
    expect(stored?.status).toBe("connected");
    expect(stored?.displayName).toBe("Renamed");
  });
});

describe("validate", () => {
  const probe = (overrides: Partial<ConnectionProbe> = {}): ConnectionProbe => ({
    assume: () =>
      Promise.resolve<AssumeOutcome>({
        ok: true,
        accountId: "123456789012",
        credentials: CREDENTIALS,
      }),
    assumeWithSession: () =>
      Promise.resolve<AssumeOutcome>({
        ok: false,
        failure: "access-denied",
        message: "AccessDenied",
      }),
    probeReadPermissions: () => Promise.resolve([{ action: "lambda:ListFunctions", ok: true }]),
    probeRegion: () => Promise.resolve({ ok: true }),
    readBootstrapVersion: () => Promise.resolve({ ok: true, version: "20" }),
    ...overrides,
  });

  it("stores the report and publishes AwsAccountConnected on first success", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({
      workspaceId: "ws_1",
      awsAccountId: "123456789012",
      status: "pending",
    });
    await connections.create(connection);
    const publish = vi.fn().mockResolvedValue(undefined);

    const result = await run(
      createValidateAwsConnectionHandler({
        memberships,
        connections,
        probe: probe(),
        publish,
      }),
      event({ connectionId: connection.id }),
    );

    expect(result.statusCode).toBe(200);
    const stored = await connections.get("ws_1", connection.id);
    expect(stored?.status).toBe("connected");
    expect(stored?.lastValidation?.checks).toHaveLength(9);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0]?.[0]).toMatchObject({
      awsAccountId: "123456789012",
      deploymentEnabled: true,
    });
  });

  it("does not re-publish when an already-connected connection is re-validated", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({
      workspaceId: "ws_1",
      awsAccountId: "123456789012",
      status: "connected",
    });
    await connections.create(connection);
    const publish = vi.fn().mockResolvedValue(undefined);

    await run(
      createValidateAwsConnectionHandler({
        memberships,
        connections,
        probe: probe(),
        publish,
      }),
      event({ connectionId: connection.id }),
    );

    expect(publish).not.toHaveBeenCalled();
  });

  it("returns no credential material in the response body (ADR 004)", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1", awsAccountId: "123456789012" });
    await connections.create(connection);

    const result = await run(
      createValidateAwsConnectionHandler({
        memberships,
        connections,
        probe: probe(),
        publish: vi.fn().mockResolvedValue(undefined),
      }),
      event({ connectionId: connection.id }),
    );

    expect(result.body).not.toContain(CREDENTIALS.secretAccessKey);
    expect(result.body).not.toContain(CREDENTIALS.sessionToken);
  });

  it("refuses to validate a revoked connection", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1", status: "revoked" });
    await connections.create(connection);

    const result = await run(
      createValidateAwsConnectionHandler({
        memberships,
        connections,
        probe: probe(),
        publish: vi.fn(),
      }),
      event({ connectionId: connection.id }),
    );

    expect(result.statusCode).toBe(409);
  });
});

describe("delete", () => {
  const handler = () =>
    createDeleteAwsConnectionHandler({
      memberships,
      connections,
      environments: new EnvironmentReader(table),
    });

  it("revokes rather than erasing, keeping the audit trail", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1" });
    await connections.create(connection);

    const result = await run(handler(), event({ connectionId: connection.id }));
    expect(result.statusCode).toBe(200);
    expect((await connections.get("ws_1", connection.id))?.status).toBe("revoked");
  });

  it("refuses while an environment still points at it, instead of silently unconfiguring it", async () => {
    await seedMembership("admin");
    const connection = makeAwsConnection({ workspaceId: "ws_1" });
    await connections.create(connection);
    const environment = makeEnvironment({
      workspaceId: "ws_1",
      projectId: "proj_1",
      name: "prod",
      status: "configured",
      awsConnectionId: connection.id,
      region: "eu-west-1",
    });
    await table.put({
      ...environment,
      ...environmentKey("ws_1", "proj_1", "prod"),
    });

    const result = await run(handler(), event({ connectionId: connection.id }));
    expect(result.statusCode).toBe(409);
    expect(result.body).toContain("CONNECTION_IN_USE");
    expect(result.body).toContain("proj_1/prod");
  });
});
