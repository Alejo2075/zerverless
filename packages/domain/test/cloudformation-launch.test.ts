import { describe, expect, it } from "vitest";

import { buildLaunchStackUrl, expectedRoleArns } from "../src/cloudformation-launch.js";

const params = {
  region: "eu-west-1",
  templateUrl: "https://templates.example.com/templates/aws-connect-v1.json",
  zerverlessAccountId: "111111111111",
  zerverlessStage: "dev",
  externalId: "ext-123",
  bootstrapQualifier: "hnb659fds",
  enableCostExplorer: false,
  connectionSuffix: "abc123",
};

describe("buildLaunchStackUrl", () => {
  it("targets the quick-create form in the requested region", () => {
    const url = buildLaunchStackUrl(params);
    expect(url.startsWith("https://eu-west-1.console.aws.amazon.com/cloudformation/home")).toBe(
      true,
    );
    expect(url).toContain("#/stacks/quickcreate?");
  });

  it("supplies every template parameter, since a missing one leaves an unfillable field", () => {
    const query = new URLSearchParams(buildLaunchStackUrl(params).split("?")[2]);
    expect(query.get("param_ZerverlessAccountId")).toBe("111111111111");
    expect(query.get("param_ZerverlessStage")).toBe("dev");
    expect(query.get("param_ExternalId")).toBe("ext-123");
    expect(query.get("param_ConnectionSuffix")).toBe("abc123");
    expect(query.get("param_BootstrapQualifier")).toBe("hnb659fds");
    expect(query.get("param_EnableCostExplorer")).toBe("false");
    expect(query.get("templateURL")).toBe(params.templateUrl);
    expect(query.get("stackName")).toBe("zerverless-connect-abc123");
  });

  it("passes cost-explorer opt-in through as a string boolean", () => {
    const url = buildLaunchStackUrl({ ...params, enableCostExplorer: true });
    expect(url).toContain("param_EnableCostExplorer=true");
  });
});

describe("expectedRoleArns", () => {
  it("predicts both ARNs the stack will output", () => {
    expect(expectedRoleArns({ awsAccountId: "123456789012", connectionSuffix: "abc123" })).toEqual({
      readRoleArn: "arn:aws:iam::123456789012:role/ZerverlessReadRole-abc123",
      deploymentRoleArn: "arn:aws:iam::123456789012:role/ZerverlessDeploymentRole-abc123",
    });
  });
});
