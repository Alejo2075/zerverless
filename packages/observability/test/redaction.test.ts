import { describe, expect, it } from "vitest";

import { redact, redactMessage } from "../src/redaction.js";

describe("redact", () => {
  it("removes an assumed session's credentials, the ADR 004 case this exists for", () => {
    const session = {
      credentials: {
        accessKeyId: "ASIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG",
        sessionToken: "FQoGZXIvYXdzEBYaD",
      },
      expiration: "2026-01-01T00:00:00.000Z",
    };
    expect(redact(session)).toEqual({
      credentials: "[redacted]",
      expiration: "2026-01-01T00:00:00.000Z",
    });
  });

  it("redacts the external ID, which is a shared secret with the customer", () => {
    expect(redact({ connectionId: "conn_1", externalId: "abc" })).toEqual({
      connectionId: "conn_1",
      externalId: "[redacted]",
    });
  });

  it("catches credentials that arrive without a telling key name", () => {
    expect(redact({ note: "used ASIAIOSFODNN7EXAMPLE today" })).toEqual({
      note: "used [redacted] today",
    });
    expect(redact("token is ghs_abcdefghijklmnop1234")).toBe("token is [redacted]");
  });

  it("does not mutate the input, which the caller is still using", () => {
    const input = { externalId: "abc" };
    redact(input);
    expect(input.externalId).toBe("abc");
  });

  it("survives the circular references SDK error objects contain", () => {
    const error: Record<string, unknown> = { name: "AccessDenied" };
    error.self = error;
    expect(redact(error)).toEqual({ name: "AccessDenied", self: "[circular]" });
  });

  it("leaves ordinary values alone", () => {
    expect(redact({ region: "eu-west-1", count: 3, ok: true, missing: null })).toEqual({
      region: "eu-west-1",
      count: 3,
      ok: true,
      missing: null,
    });
  });
});

describe("redactMessage", () => {
  it("strips a leaked key from an error message", () => {
    expect(redactMessage(new Error("denied for AKIAIOSFODNN7EXAMPLE"))).toBe(
      "denied for [redacted]",
    );
  });
});
