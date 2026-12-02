# ADR 001: Use AWS as the Initial Cloud Provider

## Status

Accepted

## Context

Zerverless is designed to create, operate, optimize, and deploy serverless applications.

Supporting several cloud providers in the MVP would require different service models, identity systems, deployment mechanisms, observability integrations, pricing models, and infrastructure abstractions.

This would increase complexity before the core product loop has been validated.

## Decision

The Zerverless MVP will support AWS only.

The initial product will focus on AWS serverless workloads and AWS-native integrations.

Initial supported services include:

- AWS Lambda
- Amazon API Gateway
- Amazon DynamoDB
- Amazon SQS
- Amazon EventBridge
- Amazon CloudWatch
- AWS Step Functions
- Amazon SNS
- Amazon S3
- Amazon Cognito

Support for other cloud providers is outside the MVP.

## Consequences

### Positive

- The product can provide deeper AWS-specific functionality.
- Architecture generation can use validated AWS patterns.
- Discovery and operational analysis can rely on AWS-native data.
- Security and deployment workflows can be designed around IAM and AWS STS.
- The MVP remains focused and achievable.

### Negative

- Users with workloads on other cloud providers cannot use the MVP.
- Some domain models may initially reflect AWS concepts.
- Multi-cloud support will require future architectural work.

## Follow-up

Future cloud-provider support must be introduced through a new architecture decision and must not reduce the quality of the AWS experience.
