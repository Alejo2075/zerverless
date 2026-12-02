# ADR 003: Use TypeScript as the Initial Development Language

## Status

Accepted

## Context

Zerverless includes a web platform, CLI, backend services, AWS CDK infrastructure, shared contracts, application generation, validation, and Lambda code generation.

Using one primary language in the MVP reduces duplication and simplifies shared tooling, type safety, testing, and developer experience.

## Decision

TypeScript will be the primary language for the Zerverless MVP.

TypeScript will be used for:

- Backend services
- AWS Lambda functions
- AWS CDK infrastructure
- CLI development
- Shared domain packages
- API contracts
- SDKs
- Validation
- Generated Lambda application code

Generated Lambda code will initially support TypeScript only.

The generation architecture must remain extensible so Python, Java, C#, and Go can be added later without rewriting the core product.

## Consequences

### Positive

- Shared types can be reused across applications and services.
- Frontend, backend, CLI, and infrastructure can share tooling.
- Generated code and CDK can live in one project.
- The contributor experience is simpler.
- Runtime validation can complement static typing.

### Negative

- Users requiring another Lambda runtime are not supported initially.
- TypeScript becomes a temporary constraint on generated applications.
- Language-specific abstractions must not leak into the core domain model.

## Follow-up

Support for another Lambda runtime requires a pluggable runtime package and a separate architecture decision.
