import { describe, expect, it } from "vitest";

import { redactCustomerText } from "../src/redact.js";

describe("redactCustomerText", () => {
  it("redacts an AWS access key id", () => {
    const result = redactCustomerText("Using key AKIAIOSFODNN7EXAMPLE to call S3");
    expect(result.text).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(result.text).toContain("[REDACTED:aws-access-key-id]");
    expect(result.redactionCount).toBe(1);
  });

  it("redacts a bearer token", () => {
    const result = redactCustomerText("Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(result.text).toContain("[REDACTED:bearer-token]");
  });

  it("redacts a generic api key assignment", () => {
    const result = redactCustomerText('config = { apiKey: "sk-1234567890abcdef" }');
    expect(result.text).toContain("[REDACTED:generic-api-key-assignment]");
  });

  it("leaves ordinary log text untouched", () => {
    const text = "Order 123 processed successfully in 45ms";
    const result = redactCustomerText(text);
    expect(result.text).toBe(text);
    expect(result.redactionCount).toBe(0);
  });
});
