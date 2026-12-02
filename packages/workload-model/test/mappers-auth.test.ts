import { describe, expect, it } from "vitest";

import { apiGatewayToWorkloadResources } from "../src/mappers.js";

describe("apiGatewayToWorkloadResources — authorization", () => {
  it("lists routes without authorization, excluding CORS preflight routes", () => {
    const [resource] = apiGatewayToWorkloadResources([
      {
        arn: "arn:aws:apigateway:us-east-1::/apis/abc",
        apiId: "abc",
        name: "orders-api",
        region: "us-east-1",
        accountId: "111111111111",
        tags: {},
        protocolType: "HTTP",
        routes: [
          { routeKey: "POST /orders", authorizationType: "NONE" },
          { routeKey: "OPTIONS /orders", authorizationType: "NONE" },
          { routeKey: "GET /orders", authorizationType: "JWT" },
          { routeKey: "GET /legacy" },
        ],
      },
    ]);
    expect(resource?.configuration.unauthenticatedRoutes).toEqual(["POST /orders", "GET /legacy"]);
  });
});
