import type { AwsCredentials } from "@zerverless/aws";

/**
 * The port the connection validator talks to. Every call the validator makes
 * against a customer account goes through this interface, so the validator
 * itself is pure logic and every branch of the failure taxonomy is unit
 * testable with a fake — no AWS access, no network, no mocking of the SDK.
 *
 * `services/connections/src/aws/aws-probe.ts` is the real implementation.
 */

export type AssumeFailure =
  "access-denied" | "region-disabled" | "invalid-role-arn" | "throttled" | "unknown";

export type AssumeOutcome =
  | { ok: true; accountId: string; credentials: AwsCredentials }
  | { ok: false; failure: AssumeFailure; message: string };

export interface ProbeOutcome {
  ok: boolean;
  message?: string;
}

export interface ReadProbeResult extends ProbeOutcome {
  /** The IAM action attempted, e.g. `lambda:ListFunctions`. */
  action: string;
}

export interface BootstrapOutcome extends ProbeOutcome {
  version?: string;
}

export interface ConnectionProbe {
  /** Assumes a customer role and returns the identity the session actually resolves to. */
  assume(input: {
    roleArn: string;
    externalId: string;
    region: string;
    sessionName: string;
  }): Promise<AssumeOutcome>;

  /**
   * Attempts a representative read call per supported service family. A
   * representative subset rather than one call per granted action: the full
   * action list is asserted against the published template by
   * `infrastructure/test/aws-connect-template.test.ts`, so what needs checking
   * live is that the role was actually created from that template and works.
   */
  probeReadPermissions(credentials: AwsCredentials, region: string): Promise<ReadProbeResult[]>;

  /** Confirms the region is enabled for the account, using a call that needs no permission. */
  probeRegion(credentials: AwsCredentials, region: string): Promise<ProbeOutcome>;

  /** Reads `/cdk-bootstrap/<qualifier>/version` — absent means the account is not bootstrapped. */
  readBootstrapVersion(
    credentials: AwsCredentials,
    region: string,
    qualifier: string,
  ): Promise<BootstrapOutcome>;

  /**
   * Attempts to assume `roleArn` **using an already-assumed session**. Used for
   * the negative separation check: this call is expected to fail.
   */
  assumeWithSession(input: {
    credentials: AwsCredentials;
    roleArn: string;
    externalId: string;
    region: string;
    sessionName: string;
  }): Promise<AssumeOutcome>;
}
