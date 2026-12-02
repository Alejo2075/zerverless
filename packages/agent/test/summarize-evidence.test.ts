import { describe, expect, it } from "vitest";

import { summarizeEvidence } from "../src/summarize-evidence.js";

describe("summarizeEvidence", () => {
  it("redacts and passes through short text as-is", () => {
    const results = summarizeEvidence([{ kind: "log", rawText: "Order 123 processed", s3Ref: "s3://bucket/key" }]);
    expect(results[0]?.summary).toBe("Order 123 processed");
    expect(results[0]?.kind).toBe("log");
    expect(results[0]?.s3Ref).toBe("s3://bucket/key");
  });

  it("truncates text longer than the summary limit", () => {
    const longText = "x".repeat(3000);
    const results = summarizeEvidence([{ kind: "metric", rawText: longText }]);
    expect(results[0]?.summary.length).toBeLessThan(longText.length);
    expect(results[0]?.summary).toContain("truncated");
  });

  it("redacts secrets before summarizing", () => {
    const results = summarizeEvidence([{ kind: "log", rawText: "key=AKIAIOSFODNN7EXAMPLE" }]);
    expect(results[0]?.summary).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });
});
