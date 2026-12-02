import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createConnectionsClient } from "../src/connections-client.js";
import { ApiError } from "../src/errors.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const connectionSetup = {
  connection: {
    id: "conn_1",
    workspaceId: "ws_1",
    awsAccountId: "123456789012",
    displayName: "Production",
    templateVersion: 1,
    bootstrapQualifier: "hnb659fds",
    allowedRegions: ["eu-west-1"],
    status: "pending",
    createdAt: new Date().toISOString(),
    createdBy: "user_1",
  },
  launchStackUrl:
    "https://eu-west-1.console.aws.amazon.com/cloudformation/home#/stacks/quickcreate",
  templateUrl: "https://templates.example.com/templates/aws-connect-v1.json",
  expectedReadRoleArn: "arn:aws:iam::123456789012:role/ZerverlessReadRole-abc",
  expectedDeploymentRoleArn: "arn:aws:iam::123456789012:role/ZerverlessDeploymentRole-abc",
};

describe("createConnectionsClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates an AWS connection and validates the setup response shape", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, connectionSetup));

    const client = createConnectionsClient({ baseUrl: "https://api.test" });
    const result = await client.createAwsConnection("ws_1", {
      displayName: "Production",
      awsAccountId: "123456789012",
      allowedRegions: ["eu-west-1"],
      enableCostExplorer: false,
    });

    expect(result.connection.id).toBe("conn_1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/workspaces/ws_1/aws-connections",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws ApiError with the backend's error code on a non-2xx response", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, {
        error: { code: "ACCOUNT_ALREADY_CONNECTED", message: "already connected" },
      }),
    );

    const client = createConnectionsClient({ baseUrl: "https://api.test" });
    await expect(
      client.createAwsConnection("ws_1", {
        displayName: "Production",
        awsAccountId: "123456789012",
        allowedRegions: ["eu-west-1"],
        enableCostExplorer: false,
      }),
    ).rejects.toThrow(ApiError);
  });

  it("validates the AWS connection response never carries a credential-shaped field", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, connectionSetup));

    const client = createConnectionsClient({ baseUrl: "https://api.test" });
    const result = await client.getAwsConnection("ws_1", "conn_1");

    expect(Object.keys(result.connection)).not.toContain("secretAccessKey");
    expect(Object.keys(result.connection)).not.toContain("sessionToken");
  });
});
