import { Stack, type StackProps } from "aws-cdk-lib";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

import type { StageConfig } from "../../config/stage.js";

export interface FoundationStackProps extends StackProps {
  config: StageConfig;
}

/**
 * Stage-scoped bootstrap stack (aws-cdk-ts-infra skill): deployed once per
 * stage, ahead of every other stack, as Phase 2's "the platform can deploy
 * its own foundational infrastructure" smoke test (docs/roadmap.md). Not a
 * "global" stack in the skill's sense — it has no shared, cross-stage
 * resources (no hosted zone, no org-wide cert); DnsStack is the one that
 * fits that shape. Deliberately holds no phase-specific resources (no
 * Cognito, no business DynamoDB table, no EventBridge bus) — those belong to
 * the phase that actually needs them.
 */
export class FoundationStack extends Stack {
  constructor(scope: Construct, id: string, props: FoundationStackProps) {
    super(scope, id, props);
    const { config } = props;

    new StringParameter(this, "FoundationDeployed", {
      parameterName: `/zerverless/${config.stage}/foundation/deployed`,
      stringValue: new Date().toISOString(),
      description: "Marks that the CDK deployment pipeline is live for this stage.",
    });
  }
}
