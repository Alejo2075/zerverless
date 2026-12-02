import { describe, expect, it } from "vitest";

import { buildFinding } from "../src/finding-builder.js";

describe("buildFinding", () => {
  it("assembles a well-formed open Finding with defaults", () => {
    const finding = buildFinding({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      source: "operate",
      type: "incident",
      category: "reliability",
      severity: "high",
      confidence: "medium",
      evidence: [{ kind: "log", summary: "5xx spike" }],
      impact: "Checkout is failing for ~10% of requests.",
      explanation: "The order Lambda started throwing after the last deploy.",
      recommendation: "Roll back to the previous version.",
    });

    expect(finding.id).toMatch(/^finding_/);
    expect(finding.status).toBe("open");
    expect(finding.relatedResources).toEqual([]);
    expect(finding.relatedFindingIds).toEqual([]);
    expect(finding.checkId).toBeUndefined();
  });

  it("carries checkId/checkVersion for Optimize-origin findings", () => {
    const finding = buildFinding({
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      source: "optimize",
      type: "opportunity",
      category: "cost",
      severity: "low",
      confidence: "high",
      evidence: [],
      impact: "~$3/mo",
      explanation: "Lambda is over-provisioned.",
      recommendation: "Reduce memory to 256MB.",
      checkId: "lambda-over-provisioned-memory",
      checkVersion: "1.0.0",
    });

    expect(finding.source).toBe("optimize");
    expect(finding.checkId).toBe("lambda-over-provisioned-memory");
    expect(finding.checkVersion).toBe("1.0.0");
  });
});
