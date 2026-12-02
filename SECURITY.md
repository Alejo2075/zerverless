# Security Policy

Zerverless connects to AWS accounts and can deploy infrastructure into them. We take security reports seriously.

## Reporting a vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Email **hello@zerverless.com** (or use GitHub's private vulnerability reporting on this repository) with:

- A description of the vulnerability and its impact.
- Steps to reproduce, or a proof of concept.
- The affected component (console, a backend service, the CDK app, the customer connection template, generated infrastructure, …) and version or commit.

We will acknowledge the report, keep you updated, and credit you in the release notes if you wish. Please allow reasonable time for a fix before public disclosure.

## Supported versions

Security fixes land on `main` and in the latest release.

## Scope

This policy covers the code in this repository. Each installation is operated by whoever deployed it; securing that AWS account (root user, IAM, CloudTrail, Budgets) is the operator's responsibility — see `docs/self-hosting.md` → Security checklist.

## Security principles

See `docs/architecture.md` → Security and `docs/decisions/` for the full reasoning:

- No permanent AWS credentials for connected accounts — cross-account IAM roles with temporary STS credentials only (ADR 004).
- Read and deployment roles stay separate; deployment roles delegate to CDK bootstrap roles (ADR 014, ADR 015).
- Explicit human approval before any deployment or rollback (ADR 005).
- Invite-only sign-up by default (ADR 036).
- Least-privilege IAM everywhere; each service writes only its own entity types (ADR 007, ADR 010).
- No secrets in the repository; installation settings live in a gitignored `zerverless.config.json`.
