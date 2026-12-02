import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { RemovalPolicy } from "aws-cdk-lib";
import { describe, expect, it } from "vitest";

import { buildStageConfig, loadStageConfig } from "../config/stage.js";

function writeConfig(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), "zerverless-config-"));
  const path = join(dir, "zerverless.config.json");
  writeFileSync(path, JSON.stringify(content));
  return path;
}

describe("buildStageConfig", () => {
  it("defaults to invite-only sign-up, no email, and localhost as a dev origin", () => {
    const config = buildStageConfig("dev", { account: "123456789012" });

    expect(config.signUp).toEqual({
      mode: "invite-only",
      adminEmails: [],
      allowedEmailDomains: [],
    });
    expect(config.email).toBeUndefined();
    expect(config.localDevOrigins).toEqual(["http://localhost:5173"]);
    expect(config.authDomainPrefix).toBe("zerverless-dev-123456789012");
  });

  it("retains data and protects stacks in prod only", () => {
    expect(buildStageConfig("prod", { account: "123456789012" })).toMatchObject({
      statefulRemovalPolicy: RemovalPolicy.RETAIN,
      retainData: true,
      terminationProtection: true,
      localDevOrigins: [],
    });
    expect(buildStageConfig("dev", { account: "123456789012" }).retainData).toBe(false);
  });

  it("rejects a domain email identity without a domain", () => {
    expect(() =>
      buildStageConfig("dev", { email: { fromAddress: "a@example.com", identity: "domain" } }),
    ).toThrow(/requires a domain/);
  });

  it("rejects a custom domain outside us-east-1", () => {
    expect(() =>
      buildStageConfig("prod", {
        region: "eu-west-1",
        domain: { hostedZoneId: "Z1", zoneName: "example.com" },
      }),
    ).toThrow(/requires region us-east-1/);
  });

  it("rejects an invalid account id", () => {
    expect(() => buildStageConfig("dev", { account: "abc" })).toThrow();
  });
});

describe("loadStageConfig", () => {
  it("reads the requested stage from the file", () => {
    const path = writeConfig({
      stages: {
        prod: { account: "210987654321", region: "eu-west-1", authDomainPrefix: "acme-zv" },
      },
    });

    const config = loadStageConfig("prod", path);
    expect(config).toMatchObject({
      account: "210987654321",
      region: "eu-west-1",
      authDomainPrefix: "acme-zv",
    });
  });

  it("falls back to defaults when the file does not exist", () => {
    const config = loadStageConfig("dev", "/nonexistent/zerverless.config.json");
    expect(config.stage).toBe("dev");
  });

  it("rejects an unknown stage", () => {
    expect(() => loadStageConfig("staging")).toThrow(/stage=dev\|prod/);
  });
});
