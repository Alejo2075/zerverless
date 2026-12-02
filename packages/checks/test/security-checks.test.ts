import type { WorkloadResource } from "@zerverless/workload-model";
import { describe, expect, it } from "vitest";

import { apiGatewayUnauthenticatedRoutesCheck } from "../src/checks/api-gateway-unauthenticated-routes.js";
import { lambdaDeprecatedRuntimeCheck } from "../src/checks/lambda-deprecated-runtime.js";

const context = (resources: WorkloadResource[]) => ({
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "prod",
  resources,
});

function lambda(runtime: string): WorkloadResource {
  return {
    id: `res_${runtime}`,
    arn: `arn:aws:lambda:us-east-1:111111111111:function:fn-${runtime}`,
    service: "lambda",
    type: "function",
    name: `fn-${runtime}`,
    region: "us-east-1",
    accountId: "111111111111",
    tags: {},
    configuration: { runtime, memorySize: 512, timeoutSeconds: 10 },
    associationStatus: "associated",
  };
}

function api(unauthenticatedRoutes: string[]): WorkloadResource {
  return {
    id: "res_api",
    arn: "arn:aws:apigateway:us-east-1::/apis/abc",
    service: "api-gateway",
    type: "api",
    name: "orders-api",
    region: "us-east-1",
    accountId: "111111111111",
    tags: {},
    configuration: { apiId: "abc", protocolType: "HTTP", routeCount: 3, unauthenticatedRoutes },
    associationStatus: "associated",
  };
}

describe("lambdaDeprecatedRuntimeCheck", () => {
  it("flags deprecated runtimes as high-severity security findings", () => {
    const findings = lambdaDeprecatedRuntimeCheck.detect(
      context([lambda("nodejs16.x"), lambda("python3.8")]),
    );
    expect(findings).toHaveLength(2);
    expect(findings[0]).toMatchObject({
      category: "security",
      severity: "high",
      checkId: "lambda-deprecated-runtime",
    });
  });

  it("ignores supported runtimes", () => {
    expect(
      lambdaDeprecatedRuntimeCheck.detect(context([lambda("nodejs22.x"), lambda("python3.13")])),
    ).toEqual([]);
  });
});

describe("apiGatewayUnauthenticatedRoutesCheck", () => {
  it("flags write routes without authorization as high severity", () => {
    const findings = apiGatewayUnauthenticatedRoutesCheck.detect(
      context([api(["POST /orders", "GET /health"])]),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      category: "security",
      severity: "high",
      confidence: "medium",
    });
    expect(findings[0]?.evidence[0]?.summary).toContain("POST /orders");
  });

  it("treats read-only public routes as medium severity", () => {
    const findings = apiGatewayUnauthenticatedRoutesCheck.detect(context([api(["GET /health"])]));
    expect(findings[0]?.severity).toBe("medium");
  });

  it("ignores fully authorized APIs", () => {
    expect(apiGatewayUnauthenticatedRoutesCheck.detect(context([api([])]))).toEqual([]);
  });
});
