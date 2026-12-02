# ADR 005: Require Explicit Approval Before Deployment

## Status

Accepted

## Context

Zerverless can generate application and infrastructure changes that affect customer AWS workloads.

Automatically applying changes in the MVP would increase operational risk, reduce user control, and require more advanced rollback, policy, and verification systems.

Production environments require stronger safeguards than development environments.

## Decision

All customer workload deployments will require explicit user approval.

Before deployment, Zerverless must present reviewable information such as:

- Application code changes
- AWS CDK changes
- Infrastructure diff
- IAM changes
- Affected resources
- Validation results
- Expected impact
- Estimated product usage
- Deployment steps
- Verification steps
- Recovery information

Deployments will run in isolated temporary execution environments using temporary AWS credentials.

The initial deployment process will include:

1. Validate the approved input.
2. Run `cdk synth`.
3. Run `cdk diff`.
4. Execute `cdk deploy`.
5. Capture logs and outputs.
6. Verify the result.
7. Destroy the temporary runner.

Automatic deployment, automatic remediation, automatic production promotion, and automatic health-based rollback are outside the MVP.

Rollback will initially rely on native AWS CloudFormation behavior and manual redeployment of a previous successful version.

## Consequences

### Positive

- Users remain in control of infrastructure changes.
- Changes can be reviewed before execution.
- Production risk is reduced.
- Approval and deployment activity can be audited.
- Zerverless can launch without autonomous remediation.

### Negative

- Deployments require user interaction.
- Some workflows will be slower than fully automated systems.
- Approval rules and permissions must be implemented carefully.
- Users remain responsible for final deployment authorization.

## Follow-up

Advanced approval policies, automated promotion, automatic rollback, and controlled remediation require future architecture decisions.
