import { describe, expect, it } from "vitest";

import {
  assignEnvironmentAccountRequestSchema,
  awsAccountConnectedEventSchema,
  awsConnectionResponseSchema,
  createProjectRequestSchema,
  createAwsConnectionRequestSchema,
  createWorkspaceRequestSchema,
  updateAwsConnectionRequestSchema,
  workspaceCreatedEventSchema,
} from "../src/index.js";

describe("createWorkspaceRequestSchema", () => {
  it("accepts a valid payload", () => {
    const result = createWorkspaceRequestSchema.safeParse({ name: "Acme Corp", type: "shared" });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid workspace type", () => {
    const result = createWorkspaceRequestSchema.safeParse({ name: "Acme", type: "enterprise" });
    expect(result.success).toBe(false);
  });
});

describe("createProjectRequestSchema", () => {
  it("rejects an empty name", () => {
    expect(createProjectRequestSchema.safeParse({ name: "" }).success).toBe(false);
  });
});

describe("workspaceCreatedEventSchema", () => {
  it("accepts a well-formed event payload", () => {
    const result = workspaceCreatedEventSchema.safeParse({
      workspaceId: "ws_1",
      ownerId: "user_1",
      name: "Acme",
      type: "personal",
      createdAt: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe("createAwsConnectionRequestSchema", () => {
  it("accepts a well-formed connection request", () => {
    const result = createAwsConnectionRequestSchema.safeParse({
      displayName: "Production",
      awsAccountId: "123456789012",
      allowedRegions: ["eu-west-1", "us-east-1"],
    });
    expect(result.success).toBe(true);
    expect(result.data?.enableCostExplorer).toBe(false);
  });

  it("rejects an account id that is not 12 digits", () => {
    expect(
      createAwsConnectionRequestSchema.safeParse({
        displayName: "Production",
        awsAccountId: "12345",
        allowedRegions: ["eu-west-1"],
      }).success,
    ).toBe(false);
  });

  it("rejects a malformed region code", () => {
    expect(
      createAwsConnectionRequestSchema.safeParse({
        displayName: "Production",
        awsAccountId: "123456789012",
        allowedRegions: ["europe"],
      }).success,
    ).toBe(false);
  });

  it("requires at least one region", () => {
    expect(
      createAwsConnectionRequestSchema.safeParse({
        displayName: "Production",
        awsAccountId: "123456789012",
        allowedRegions: [],
      }).success,
    ).toBe(false);
  });
});

describe("updateAwsConnectionRequestSchema", () => {
  it("rejects an ARN that is not an IAM role", () => {
    expect(
      updateAwsConnectionRequestSchema.safeParse({
        readRoleArn: "arn:aws:iam::123456789012:user/bob",
      }).success,
    ).toBe(false);
  });

  it("allows clearing the deployment role by sending null", () => {
    expect(updateAwsConnectionRequestSchema.safeParse({ deploymentRoleArn: null }).success).toBe(
      true,
    );
  });
});

describe("awsConnectionResponseSchema", () => {
  it("has no field capable of carrying AWS credentials (ADR 004)", () => {
    const fields = Object.keys(awsConnectionResponseSchema.shape);
    const credentialish = fields.filter((field) =>
      /secret|sessionToken|accessKey|credential/i.test(field),
    );
    expect(credentialish).toEqual([]);
  });
});

describe("assignEnvironmentAccountRequestSchema", () => {
  it("requires both a connection and a region", () => {
    expect(assignEnvironmentAccountRequestSchema.safeParse({ region: "eu-west-1" }).success).toBe(
      false,
    );
    expect(
      assignEnvironmentAccountRequestSchema.safeParse({
        awsConnectionId: "conn_1",
        region: "eu-west-1",
      }).success,
    ).toBe(true);
  });
});

describe("awsAccountConnectedEventSchema", () => {
  it("accepts a well-formed event payload", () => {
    expect(
      awsAccountConnectedEventSchema.safeParse({
        connectionId: "conn_1",
        workspaceId: "ws_1",
        awsAccountId: "123456789012",
        allowedRegions: ["eu-west-1"],
        deploymentEnabled: true,
        connectedAt: new Date().toISOString(),
      }).success,
    ).toBe(true);
  });
});
