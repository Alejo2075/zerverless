import { describe, expect, it } from "vitest";

import { extractLambdaArn } from "../src/discovery/api-gateway.js";

describe("extractLambdaArn", () => {
  it("returns a bare Lambda ARN as-is — the shape AWS_PROXY integrations on an HTTP API actually use", () => {
    const arn = "arn:aws:lambda:us-east-1:123456789012:function:my-fn";
    expect(extractLambdaArn(arn)).toBe(arn);
  });

  it("extracts the Lambda ARN from the older wrapped invocation URI", () => {
    const wrapped =
      "arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:123456789012:function:my-fn/invocations";
    expect(extractLambdaArn(wrapped)).toBe(
      "arn:aws:lambda:us-east-1:123456789012:function:my-fn",
    );
  });

  it("returns undefined for a non-Lambda integration URI", () => {
    expect(extractLambdaArn("https://example.com/webhook")).toBeUndefined();
  });

  it("returns undefined when there is no integration URI", () => {
    expect(extractLambdaArn(undefined)).toBeUndefined();
  });
});
