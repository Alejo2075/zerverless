import { describe, expect, it } from "vitest";

import {
  isDeploymentTerminal,
  recoveryGuidanceFor,
  resolveDeploymentOutcome,
} from "../src/index.js";

describe("resolveDeploymentOutcome", () => {
  it("succeeds only when the build succeeded and the runner reported success", () => {
    expect(resolveDeploymentOutcome("SUCCEEDED", { status: "succeeded" })).toEqual({
      result: "succeeded",
    });
  });

  it("treats a successful build without a success report as a runner fault", () => {
    const outcome = resolveDeploymentOutcome("SUCCEEDED", { status: "deploying" });
    expect(outcome).toMatchObject({ result: "failed", reason: "runner-fault" });
  });

  it("reports failed verification ahead of the generic build failure", () => {
    const outcome = resolveDeploymentOutcome("FAILED", {
      status: "failed",
      verificationStatus: "failed",
    });
    expect(outcome).toMatchObject({ result: "failed", reason: "verification-failed" });
  });

  it("maps stopped, timed-out, and faulted builds", () => {
    expect(resolveDeploymentOutcome("STOPPED", { status: "deploying" })).toMatchObject({
      reason: "stopped",
    });
    expect(resolveDeploymentOutcome("TIMED_OUT", { status: "deploying" })).toMatchObject({
      reason: "timed-out",
    });
    expect(resolveDeploymentOutcome("FAULT", { status: "installing" })).toMatchObject({
      reason: "runner-fault",
    });
  });

  it("keeps the runner's own error message for a failed build and adds recovery guidance", () => {
    const outcome = resolveDeploymentOutcome("FAILED", {
      status: "failed",
      error: { reason: "build-failed", message: "cdk deploy failed" },
    });
    expect(outcome).toEqual({
      result: "failed",
      reason: "build-failed",
      message: "cdk deploy failed",
      recovery: recoveryGuidanceFor("build-failed"),
    });
  });
});

describe("isDeploymentTerminal", () => {
  it("recognizes final states", () => {
    expect(isDeploymentTerminal("succeeded")).toBe(true);
    expect(isDeploymentTerminal("failed")).toBe(true);
    expect(isDeploymentTerminal("verifying")).toBe(false);
  });
});
