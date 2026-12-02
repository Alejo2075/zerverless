# ADR 006: Use AWS CodeBuild as the Deployment Runner

## Status

Accepted

## Context

Deployments must execute an immutable package in an isolated, temporary environment: install dependencies, run `cdk synth`, `cdk diff`, and `cdk deploy`, capture logs, run verification, and tear down.

AWS Lambda is a poor fit: deployments can exceed its 15-minute limit once dependency installation and a full CDK deploy are included, and Lambda's execution model is not designed for long-running CLI processes.

A self-managed container platform (Amazon ECS or Fargate tasks orchestrated directly) would work but requires operating cluster or task-definition lifecycle management that adds no value for a workload that just needs to run a bounded CLI job per deployment.

## Decision

AWS CodeBuild will run deployments.

Each deployment triggers a CodeBuild run with:

- The immutable deployment package as input.
- Temporary deployment-role credentials scoped to the target customer account.
- A buildspec that installs dependencies, runs `cdk synth`, `cdk diff`, `cdk deploy`, captures logs and outputs, and runs verification.

The CodeBuild project is defined in `infrastructure/`. Buildspec and entrypoint scripts live in `services/deployment/runner/`, owned by `services/deployment`.

CodeBuild's local and S3 build caching must be disabled for deployment runs, or scoped per customer account if enabled. This is a multi-tenant execution environment: build caching shared across different customers' deployments risks leaking one customer's dependency artifacts or build output into another's run.

## Consequences

### Positive

- No idle cost: CodeBuild is pay-per-use per build minute.
- No cluster or task infrastructure to operate.
- Native support for arbitrary dependency installation and CLI execution.
- Execution time limits (up to 8 hours) comfortably exceed any expected deployment duration.
- Isolated by default: each build runs in its own container.

### Negative

- CodeBuild is AWS-specific, reinforcing the AWS-only constraint already accepted in ADR 001.
- Cold start per build is slower than a warm Lambda invocation; acceptable given deployments are not latency-sensitive.
- Concurrent deployment throughput is bounded by account-level CodeBuild concurrency limits, which may need to be raised as usage grows.

## Follow-up

Revisit if deployment volume or duration outgrows CodeBuild's concurrency or time limits.
