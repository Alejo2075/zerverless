import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { describe, expect, it } from "vitest";

import { getCorrelationId } from "../src/correlation.js";

function makeEvent(overrides: Partial<APIGatewayProxyEventV2> = {}): APIGatewayProxyEventV2 {
  return {
    headers: {},
    requestContext: { requestId: "req-fallback-id" },
    ...overrides,
  } as APIGatewayProxyEventV2;
}

describe("getCorrelationId", () => {
  it("prefers the inbound x-correlation-id header", () => {
    const event = makeEvent({ headers: { "x-correlation-id": "from-header" } });
    expect(getCorrelationId(event)).toBe("from-header");
  });

  it("falls back to the API Gateway request id", () => {
    expect(getCorrelationId(makeEvent())).toBe("req-fallback-id");
  });
});
