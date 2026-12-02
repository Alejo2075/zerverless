import type { AwsConnection, AwsConnectionCheck } from "@zerverless/domain";
import { makeAwsConnection } from "@zerverless/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { validateConnection } from "../../src/validation/connection-validator.js";
import type {
  AssumeOutcome,
  BootstrapOutcome,
  ConnectionProbe,
  ProbeOutcome,
  ReadProbeResult,
} from "../../src/validation/probe.js";

const CREDENTIALS = { accessKeyId: "a", secretAccessKey: "b", sessionToken: "c" };

/**
 * A scriptable stand-in for the AWS calls. Every failure path in the taxonomy
 * is reachable by setting one field, which is the whole reason the validator
 * takes a port rather than SDK clients.
 */
class FakeProbe implements ConnectionProbe {
  assumeOutcomes = new Map<string, AssumeOutcome>();
  readResults: ReadProbeResult[] = [
    { action: "lambda:ListFunctions", ok: true },
    { action: "cloudformation:ListStacks", ok: true },
  ];
  unreachableRegions: string[] = [];
  bootstrap: BootstrapOutcome = { ok: true, version: "20" };
  /** Whether the read session can assume the deployment role — must be false. */
  separationBroken = false;

  defaultAccountId = "123456789012";

  assume(input: { roleArn: string }): Promise<AssumeOutcome> {
    const scripted = this.assumeOutcomes.get(input.roleArn);
    return Promise.resolve(
      scripted ?? { ok: true, accountId: this.defaultAccountId, credentials: CREDENTIALS },
    );
  }

  assumeWithSession(): Promise<AssumeOutcome> {
    return Promise.resolve(
      this.separationBroken
        ? { ok: true, accountId: this.defaultAccountId, credentials: CREDENTIALS }
        : { ok: false, failure: "access-denied", message: "AccessDenied" },
    );
  }

  probeReadPermissions(): Promise<ReadProbeResult[]> {
    return Promise.resolve(this.readResults);
  }

  probeRegion(_credentials: unknown, region: string): Promise<ProbeOutcome> {
    return Promise.resolve(
      this.unreachableRegions.includes(region)
        ? { ok: false, message: "unreachable" }
        : { ok: true },
    );
  }

  readBootstrapVersion(): Promise<BootstrapOutcome> {
    return Promise.resolve(this.bootstrap);
  }
}

let probe: FakeProbe;
let connection: AwsConnection;

const run = () =>
  validateConnection({
    connection,
    probe,
    sessionName: "zerverless-validate-test",
    now: () => new Date("2026-08-11T00:00:00.000Z"),
  });

const check = (checks: AwsConnectionCheck[], id: AwsConnectionCheck["id"]) =>
  checks.find((c) => c.id === id);

beforeEach(() => {
  probe = new FakeProbe();
  connection = makeAwsConnection({ awsAccountId: "123456789012", allowedRegions: ["eu-west-1"] });
});

describe("a healthy connection", () => {
  it("passes every check and reports connected", async () => {
    const report = await run();
    expect(report.status).toBe("connected");
    expect(report.checks.every((c) => c.status === "passed")).toBe(true);
    expect(report.validatedAt).toBe("2026-08-11T00:00:00.000Z");
  });

  it("covers all nine checks, so the report is never partial", async () => {
    const report = await run();
    expect(new Set(report.checks.map((c) => c.id)).size).toBe(9);
  });
});

describe("read role cannot be assumed", () => {
  it("blames the trust policy or external ID without pretending to know which", async () => {
    probe.assumeOutcomes.set(connection.readRoleArn, {
      ok: false,
      failure: "access-denied",
      message: "AccessDenied",
    });

    const report = await run();
    expect(report.status).toBe("failed");
    const failure = check(report.checks, "assume-read-role");
    expect(failure?.status).toBe("failed");
    expect(failure?.remediation).toMatch(/Re-launch the Zerverless CloudFormation stack/);
  });

  it("skips the rest instead of emitting eight failures with one cause", async () => {
    probe.assumeOutcomes.set(connection.readRoleArn, {
      ok: false,
      failure: "access-denied",
      message: "AccessDenied",
    });

    const report = await run();
    expect(report.checks.filter((c) => c.status === "failed")).toHaveLength(1);
    expect(report.checks.filter((c) => c.status === "skipped")).toHaveLength(8);
  });

  it("gives region-specific guidance when the region is not enabled", async () => {
    probe.assumeOutcomes.set(connection.readRoleArn, {
      ok: false,
      failure: "region-disabled",
      message: "UnrecognizedClientException",
    });

    const report = await run();
    expect(check(report.checks, "assume-read-role")?.remediation).toMatch(/not enabled/);
  });

  it("gives ARN-shape guidance when the ARN is malformed", async () => {
    probe.assumeOutcomes.set(connection.readRoleArn, {
      ok: false,
      failure: "invalid-role-arn",
      message: "ValidationError",
    });

    const report = await run();
    expect(check(report.checks, "assume-read-role")?.remediation).toMatch(/Outputs tab/);
  });

  it("says to retry when AWS throttled us, rather than blaming the customer's setup", async () => {
    probe.assumeOutcomes.set(connection.readRoleArn, {
      ok: false,
      failure: "throttled",
      message: "Throttling",
    });

    const report = await run();
    expect(check(report.checks, "assume-read-role")?.remediation).toMatch(/Try validating again/);
  });
});

describe("account identity", () => {
  it("fails when the role resolves to a different account than the user claimed", async () => {
    probe.defaultAccountId = "999999999999";

    const report = await run();
    expect(report.status).toBe("failed");
    const identity = check(report.checks, "read-role-identity");
    expect(identity?.status).toBe("failed");
    expect(identity?.remediation).toContain("999999999999");
    expect(identity?.remediation).toContain("123456789012");
  });
});

describe("read permissions", () => {
  it("names the missing actions and points at a template upgrade", async () => {
    probe.readResults = [
      { action: "lambda:ListFunctions", ok: true },
      { action: "logs:DescribeLogGroups", ok: false, message: "AccessDeniedException" },
    ];

    const report = await run();
    expect(report.status).toBe("failed");
    const permissions = check(report.checks, "read-permissions");
    expect(permissions?.remediation).toContain("logs:DescribeLogGroups");
    expect(permissions?.remediation).toMatch(/re-launch the current Zerverless stack/i);
  });
});

describe("regions", () => {
  it("names exactly the regions that failed", async () => {
    connection = makeAwsConnection({
      awsAccountId: "123456789012",
      allowedRegions: ["eu-west-1", "ap-south-1"],
    });
    probe.unreachableRegions = ["ap-south-1"];

    const report = await run();
    const region = check(report.checks, "region-access");
    expect(region?.status).toBe("failed");
    expect(region?.remediation).toContain("ap-south-1");
    expect(region?.remediation).not.toContain("eu-west-1");
  });
});

describe("template version", () => {
  it("prompts for an upgrade when the connection predates the current template", async () => {
    connection = makeAwsConnection({ templateVersion: 0 });

    const report = await run();
    const version = check(report.checks, "template-version");
    expect(version?.status).toBe("failed");
    expect(version?.remediation).toMatch(/Re-launch the Zerverless stack/);
  });
});

describe("deployment side", () => {
  it("degrades rather than fails when the account is not CDK-bootstrapped", async () => {
    probe.bootstrap = { ok: false, message: "ParameterNotFound" };

    const report = await run();
    expect(report.status).toBe("degraded");
    expect(check(report.checks, "cdk-bootstrap")?.remediation).toContain(
      "cdk bootstrap aws://123456789012/eu-west-1",
    );
  });

  it("includes the qualifier flag only when it is not the CDK default", async () => {
    probe.bootstrap = { ok: false };
    connection = makeAwsConnection({ bootstrapQualifier: "custom1234" });

    const report = await run();
    expect(check(report.checks, "cdk-bootstrap")?.remediation).toContain("--qualifier custom1234");
  });

  it("degrades when the deployment role cannot be assumed, since read still works", async () => {
    probe.assumeOutcomes.set(connection.deploymentRoleArn as string, {
      ok: false,
      failure: "access-denied",
      message: "AccessDenied",
    });

    const report = await run();
    expect(report.status).toBe("degraded");
    expect(check(report.checks, "cdk-bootstrap")?.status).toBe("skipped");
  });

  it("skips every deploy-side check for a read-only connection and stays connected", async () => {
    connection = makeAwsConnection({ deploymentRoleArn: undefined });

    const report = await run();
    expect(report.status).toBe("connected");
    for (const id of [
      "assume-deployment-role",
      "deployment-role-identity",
      "cdk-bootstrap",
      "role-separation",
    ] as const) {
      expect(check(report.checks, id)?.status).toBe("skipped");
    }
  });
});

describe("read and deployment separation", () => {
  it("passes when the read session is refused by the deployment role", async () => {
    const report = await run();
    expect(check(report.checks, "role-separation")?.status).toBe("passed");
  });

  it("fails the whole connection when the read role can assume the deployment role", async () => {
    probe.separationBroken = true;

    const report = await run();
    // Not "degraded": read access silently granting deploy access is a broken
    // security guarantee, not a reduced capability.
    expect(report.status).toBe("failed");
    expect(check(report.checks, "role-separation")?.remediation).toMatch(/trust policy/i);
  });
});
