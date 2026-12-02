import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { CURRENT_TEMPLATE_VERSION } from "@zerverless/domain";
import { App, DefaultStackSynthesizer } from "aws-cdk-lib";

import { AwsConnectTemplateStack, TEMPLATE_VERSION } from "./aws-connect-stack.js";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

/**
 * Where the published template lives — served by SiteStack's CloudFront
 * distribution. `services/connections/src/template.ts` derives the same name
 * from @zerverless/domain's CURRENT_TEMPLATE_VERSION; the assertion below fails
 * the build if the two version constants ever drift apart.
 */
export const TEMPLATE_FILE_NAME = `aws-connect-v${TEMPLATE_VERSION}.json`;

// Widened to `number` before comparing: both sides are otherwise the same
// literal type, which makes the mismatch branch unreachable to the type
// checker (and its template literals invalid) even though it's a real,
// intentionally-checked runtime condition guarding against future drift.
const infrastructureVersion: number = TEMPLATE_VERSION;
const domainVersion: number = CURRENT_TEMPLATE_VERSION;
if (infrastructureVersion !== domainVersion) {
  throw new Error(
    `Template version mismatch: infrastructure has v${infrastructureVersion}, @zerverless/domain has v${domainVersion}.`,
  );
}

export const TEMPLATE_OUTPUT_PATH = join(
  REPO_ROOT,
  "infrastructure",
  "customer-templates",
  "published",
  TEMPLATE_FILE_NAME,
);

/**
 * Synthesizes the customer template to a plain object. Kept separate from
 * `generate.ts` so tests can assert on the exact JSON customers receive without
 * touching the filesystem.
 */
export function synthesizeAwsConnectTemplate(): Record<string, unknown> {
  const app = new App({
    outdir: join(REPO_ROOT, "infrastructure", "cdk.out", "customer"),
    // No CDKMetadata resource: this template is launched by customers in their
    // own accounts, and it should contain nothing but the two roles it creates.
    analyticsReporting: false,
  });
  const stack = new AwsConnectTemplateStack(app, "zerverless-connect", {
    description: "Grants Zerverless read and (optionally) deployment access to this AWS account.",
    // Without this, CDK adds a BootstrapVersion parameter and a rule that
    // refuses to deploy unless the account is CDK-bootstrapped — which would
    // make bootstrapping a prerequisite for read-only connection, the exact
    // opposite of what ADR 015 decided.
    synthesizer: new DefaultStackSynthesizer({ generateBootstrapVersionRule: false }),
  });
  return app.synth().getStackByName(stack.stackName).template as Record<string, unknown>;
}

export function renderAwsConnectTemplate(): string {
  return `${JSON.stringify(synthesizeAwsConnectTemplate(), null, 2)}\n`;
}
