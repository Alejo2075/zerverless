import {
  CURRENT_TEMPLATE_VERSION,
  DEFAULT_BOOTSTRAP_QUALIFIER,
  deriveStatus,
} from "@zerverless/domain";
import type {
  AwsConnection,
  AwsConnectionCheck,
  AwsConnectionValidationReport,
} from "@zerverless/domain";

import type { AssumeFailure, AssumeOutcome, ConnectionProbe } from "./probe.js";

/**
 * Runs every check the connection needs and produces a report where each
 * failure carries the specific thing the user has to do about it
 * (docs/architecture.md — Failure Handling: errors "must be actionable").
 *
 * Synchronous by design: this is a handful of AWS calls that finish in seconds,
 * not the multi-minute work Step Functions exists for. If it ever outgrows an
 * API Gateway integration timeout it becomes a job — not before.
 */

export interface ValidateConnectionInput {
  connection: AwsConnection;
  probe: ConnectionProbe;
  sessionName: string;
  /** Injected so reports are deterministic in tests. */
  now?: () => Date;
}

/**
 * `assume` cannot tell a wrong external ID from a missing role from a trust
 * policy naming a different principal — STS answers AccessDenied to all three
 * for a cross-account role. Rather than guess, the guidance names every cause
 * and points at the one action that fixes all of them.
 */
const ASSUME_REMEDIATION: Record<AssumeFailure, string> = {
  "access-denied":
    "The role exists but did not accept us, or does not exist at all. Re-launch the Zerverless CloudFormation stack in this account — it recreates the role with the right trust policy and external ID — then paste the new role ARN from the stack outputs.",
  "region-disabled":
    "This AWS region is not enabled for the account. Enable it in the AWS console (Account settings → Regions), or remove it from this connection's regions.",
  "invalid-role-arn":
    "The role ARN is malformed. Copy it exactly from the CloudFormation stack's Outputs tab.",
  throttled: "AWS throttled the request. Try validating again in a few seconds.",
  unknown: "AWS rejected the request for an unexpected reason. Try again, then contact support.",
};

function passed(id: AwsConnectionCheck["id"], label: string, detail?: string): AwsConnectionCheck {
  return { id, label, status: "passed", ...(detail ? { detail } : {}) };
}

function failed(
  id: AwsConnectionCheck["id"],
  label: string,
  remediation: string,
  detail?: string,
): AwsConnectionCheck {
  return { id, label, status: "failed", remediation, ...(detail ? { detail } : {}) };
}

function skipped(id: AwsConnectionCheck["id"], label: string, detail: string): AwsConnectionCheck {
  return { id, label, status: "skipped", detail };
}

export async function validateConnection(
  input: ValidateConnectionInput,
): Promise<AwsConnectionValidationReport> {
  const { connection, probe, sessionName } = input;
  const now = input.now ?? (() => new Date());
  const checks: AwsConnectionCheck[] = [];
  const primaryRegion = connection.allowedRegions[0] ?? "us-east-1";

  const readAssume = await probe.assume({
    roleArn: connection.readRoleArn,
    externalId: connection.externalId,
    region: primaryRegion,
    sessionName,
  });

  if (!readAssume.ok) {
    checks.push(
      failed(
        "assume-read-role",
        "Assume the read role",
        ASSUME_REMEDIATION[readAssume.failure],
        readAssume.message,
      ),
    );
    // Nothing downstream can run without a session; report why rather than
    // emitting a wall of failures that all have the same single cause.
    return finish(checks, now, [
      "read-role-identity",
      "read-permissions",
      "region-access",
      "template-version",
      "role-separation",
      "assume-deployment-role",
      "deployment-role-identity",
      "cdk-bootstrap",
    ]);
  }

  checks.push(passed("assume-read-role", "Assume the read role"));

  // The account id is taken from the session, never from what the user typed —
  // a role in the wrong account would otherwise validate cleanly.
  if (readAssume.accountId !== connection.awsAccountId) {
    checks.push(
      failed(
        "read-role-identity",
        "Confirm the AWS account",
        `This role belongs to account ${readAssume.accountId}, but the connection was created for ${connection.awsAccountId}. Launch the stack in the intended account, or create a new connection for ${readAssume.accountId}.`,
      ),
    );
  } else {
    checks.push(passed("read-role-identity", "Confirm the AWS account", readAssume.accountId));
  }

  const probes = await probe.probeReadPermissions(readAssume.credentials, primaryRegion);
  const deniedProbes = probes.filter((result) => !result.ok);
  if (deniedProbes.length > 0) {
    checks.push(
      failed(
        "read-permissions",
        "Read permissions",
        `The role is missing permissions Zerverless needs (${deniedProbes
          .map((result) => result.action)
          .join(
            ", ",
          )}). This usually means the role was created by hand or from an older template — re-launch the current Zerverless stack to update it.`,
        deniedProbes.map((result) => `${result.action}: ${result.message ?? "denied"}`).join("; "),
      ),
    );
  } else {
    checks.push(passed("read-permissions", "Read permissions", `${probes.length} checks passed`));
  }

  const failingRegions: string[] = [];
  for (const region of connection.allowedRegions) {
    const outcome = await probe.probeRegion(readAssume.credentials, region);
    if (!outcome.ok) failingRegions.push(region);
  }
  if (failingRegions.length > 0) {
    checks.push(
      failed(
        "region-access",
        "Region access",
        `Zerverless could not reach ${failingRegions.join(", ")}. Enable the region for this AWS account (Account settings → Regions), or remove it from this connection.`,
      ),
    );
  } else {
    checks.push(passed("region-access", "Region access", connection.allowedRegions.join(", ")));
  }

  if (connection.templateVersion < CURRENT_TEMPLATE_VERSION) {
    checks.push(
      failed(
        "template-version",
        "Template version",
        `This connection was created from template v${connection.templateVersion}; v${CURRENT_TEMPLATE_VERSION} is current. Re-launch the Zerverless stack to update the role's permissions.`,
      ),
    );
  } else {
    checks.push(passed("template-version", "Template version", `v${connection.templateVersion}`));
  }

  // --- Deployment side (ADR 015) ---

  if (!connection.deploymentRoleArn) {
    checks.push(
      skipped(
        "assume-deployment-role",
        "Assume the deployment role",
        "No deployment role configured — this connection is read-only.",
      ),
      skipped("deployment-role-identity", "Confirm the deployment account", "No deployment role."),
      skipped("cdk-bootstrap", "CDK bootstrap", "No deployment role."),
      skipped(
        "role-separation",
        "Read and deployment separation",
        "No deployment role to separate from.",
      ),
    );
    return finish(checks, now, []);
  }

  /**
   * The negative check: the read session must NOT be able to assume the
   * deployment role. ADR 004 requires the separation, ADR 014 implements it via
   * differing trust prefixes — this asserts it holds in the customer's account
   * rather than trusting that the template was launched unmodified.
   */
  const separation = await probe.assumeWithSession({
    credentials: readAssume.credentials,
    roleArn: connection.deploymentRoleArn,
    externalId: connection.externalId,
    region: primaryRegion,
    sessionName: `${sessionName}-sep`,
  });
  if (separation.ok) {
    checks.push(
      failed(
        "role-separation",
        "Read and deployment separation",
        "The read role can assume the deployment role, so read access grants deployment access. The trust policy has been modified — re-launch the Zerverless CloudFormation stack to restore it.",
      ),
    );
  } else {
    checks.push(passed("role-separation", "Read and deployment separation"));
  }

  const deployAssume = await probe.assume({
    roleArn: connection.deploymentRoleArn,
    externalId: connection.externalId,
    region: primaryRegion,
    sessionName: `${sessionName}-deploy`,
  });

  if (!deployAssume.ok) {
    checks.push(
      failed(
        "assume-deployment-role",
        "Assume the deployment role",
        ASSUME_REMEDIATION[deployAssume.failure],
        deployAssume.message,
      ),
      skipped("deployment-role-identity", "Confirm the deployment account", "Role not assumable."),
      skipped("cdk-bootstrap", "CDK bootstrap", "Role not assumable."),
    );
    return finish(checks, now, []);
  }

  checks.push(passed("assume-deployment-role", "Assume the deployment role"));

  if (deployAssume.accountId !== connection.awsAccountId) {
    checks.push(
      failed(
        "deployment-role-identity",
        "Confirm the deployment account",
        `The deployment role belongs to account ${deployAssume.accountId}, not ${connection.awsAccountId}. Both roles must live in the same account.`,
      ),
    );
  } else {
    checks.push(passed("deployment-role-identity", "Confirm the deployment account"));
  }

  const bootstrap = await probe.readBootstrapVersion(
    deployAssume.credentials,
    primaryRegion,
    connection.bootstrapQualifier,
  );
  if (!bootstrap.ok) {
    const qualifierFlag =
      connection.bootstrapQualifier === DEFAULT_BOOTSTRAP_QUALIFIER
        ? ""
        : ` --qualifier ${connection.bootstrapQualifier}`;
    checks.push(
      failed(
        "cdk-bootstrap",
        "CDK bootstrap",
        `This account is not CDK-bootstrapped in ${primaryRegion}, so deployments cannot run (ADR 015). Run: cdk bootstrap aws://${connection.awsAccountId}/${primaryRegion}${qualifierFlag}`,
        bootstrap.message,
      ),
    );
  } else {
    checks.push(passed("cdk-bootstrap", "CDK bootstrap", `version ${bootstrap.version ?? "?"}`));
  }

  return finish(checks, now, []);
}

const CHECK_LABELS: Record<AwsConnectionCheck["id"], string> = {
  "assume-read-role": "Assume the read role",
  "read-role-identity": "Confirm the AWS account",
  "read-permissions": "Read permissions",
  "region-access": "Region access",
  "template-version": "Template version",
  "assume-deployment-role": "Assume the deployment role",
  "deployment-role-identity": "Confirm the deployment account",
  "cdk-bootstrap": "CDK bootstrap",
  "role-separation": "Read and deployment separation",
};

/** Marks anything that never ran as skipped, so the report always covers every check. */
function finish(
  checks: AwsConnectionCheck[],
  now: () => Date,
  unreachable: AwsConnectionCheck["id"][],
): AwsConnectionValidationReport {
  const all = [
    ...checks,
    ...unreachable.map((id) =>
      skipped(id, CHECK_LABELS[id], "Not run — the read role could not be assumed."),
    ),
  ];
  return { validatedAt: now().toISOString(), status: deriveStatus(all), checks: all };
}

export type { AssumeOutcome };
