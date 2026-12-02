# ADR 002: Use AWS CDK as the Infrastructure as Code Framework

## Status

Accepted

## Context

Zerverless needs one consistent Infrastructure as Code framework for application generation, validation, review, deployment, and rollback support.

Supporting several frameworks in the MVP would require separate generators, parsers, validation systems, diff behavior, deployment workflows, and maintenance strategies.

## Decision

AWS CDK will be the only Infrastructure as Code framework supported by the MVP.

Zerverless will generate and manage AWS CDK projects using TypeScript.

The platform may:

- Generate CDK infrastructure
- Import existing CDK repositories
- Run `cdk synth`
- Run `cdk diff`
- Run `cdk deploy`
- Compare CDK desired state with deployed AWS resources

Terraform, AWS SAM, Pulumi, and other Infrastructure as Code frameworks are outside the MVP.

## Consequences

### Positive

- Application and infrastructure generation use the same language.
- Zerverless can reuse TypeScript types and internal packages.
- Validation and deployment workflows remain consistent.
- Generated infrastructure remains editable by users.
- AWS-native constructs and patterns can be used directly.

### Negative

- Existing projects using other frameworks require migration or manual adoption.
- Zerverless cannot fully manage non-CDK infrastructure in the MVP.
- CDK version compatibility must be maintained carefully.

## Follow-up

Additional Infrastructure as Code frameworks require separate adapters and must be approved through a new architecture decision.
