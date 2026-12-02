# ADR 004: Use Cross-Account IAM Roles and Temporary AWS Credentials

## Status

Accepted

## Context

Zerverless needs access to customer AWS accounts for discovery, operational analysis, optimization, and approved deployments.

Storing permanent AWS access keys would create unnecessary security risk and make credential rotation, auditing, and permission control more difficult.

Read operations and deployment operations also require different levels of privilege.

## Decision

Customer AWS accounts will connect to Zerverless through cross-account IAM roles assumed with AWS Security Token Service.

Each connection will use:

- A role ARN
- An external ID
- A scoped trust policy
- Temporary AWS credentials
- Short session durations

Read and deployment permissions will remain separate.

The read role may support:

- Resource discovery
- Configuration inspection
- Logs and metrics access
- Deployment history inspection
- Cost inspection when enabled

The deployment role may be assumed only during an approved deployment workflow.

Zerverless will not store permanent customer AWS access keys.

Temporary credentials must never be returned to browser clients or written to logs.

## Consequences

### Positive

- Customer access uses temporary credentials.
- Permissions can follow least-privilege principles.
- Read-only adoption is possible before deployment access is granted.
- Customers can revoke access by updating or deleting the role.
- AWS CloudTrail can record role-assumption activity.

### Negative

- Initial account setup requires IAM configuration.
- Incorrect trust policies or permissions can block product features.
- Zerverless must provide connection validation and troubleshooting.
- Role and permission versions must be maintained as features evolve.

## Follow-up

The exact IAM policies, role templates, and onboarding flow must be versioned and documented separately.
