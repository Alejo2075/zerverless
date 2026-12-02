# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.1] — 2026-12-03

Security and reliability release. Upgrading is recommended for every installation.

### Security

- **Validation builds isolated** — builds that run AI-generated code can no longer write to any workspace's artifacts; their reports go to a random per-execution key (ADR 027 Amendment 2). Previously, one workspace could tamper with another workspace's approved Change Plan.
- **No more Admin → Owner escalation** — only an Owner can grant, change, or remove the Owner role, including through invitations.
- **Invitation hijacking closed** — the API rejects tokens whose email isn't verified, and Cognito keeps the original email until a changed one is verified.
- **Console security headers** — CSP, HSTS, `X-Frame-Options: DENY` / `frame-ancestors 'none'` (prevents clickjacking on approvals), `nosniff`, referrer policy.
- **Safe file paths** — generated and corrected files must use plain relative paths; downloads drop anything else (no zip slip).
- **Prompt-injection hardening** — Operate and Optimize prompts treat customer telemetry as delimited, untrusted data.
- **Dependencies** — zod 4.6.7, patched seroval/brace-expansion/cross-spawn/fflate; `archiver` replaced by `fflate`. `pnpm audit --prod` reports no known vulnerabilities.

### Fixed

- DynamoDB queries now follow pagination, so lists and the "one deployment at a time" check see every item beyond 1 MB.

## [0.1.0] — 2026-12-02

First public release of the open-source, self-hosted Zerverless engine (Apache-2.0).

### Added

- **Self-hosting** — installations configured by `zerverless.config.json`; one `STAGE=dev|prod pnpm infra:deploy`; console reads a deploy-time `/config.json`; invite-only sign-up through a Cognito PreSignUp trigger; optional SES sender for invitations (ADR 036).
- **Identity** — workspaces, projects, environments, members, roles, and invitations.
- **Connect** — cross-account read and deploy roles with temporary STS credentials, from a published CloudFormation template.
- **Discover** — inventory of Lambda, API Gateway, DynamoDB, SQS, SNS, EventBridge, Step Functions, S3, Cognito, and CloudWatch; workload model; CloudFormation drift.
- **Create** — chat-driven requirements with Amazon Bedrock, AI-generated AWS CDK and TypeScript projects, validated by a real `npm install`, `tsc --noEmit`, test run, and `cdk synth` in CodeBuild; project download.
- **Deploy** — Change Plans with validation results, explicit role-checked approval, CodeBuild deploy runner with `cdk diff`, post-deployment verification of every stack, automatic Change Plan completion or failure with recovery guidance, manual redeploy of a completed plan, and deployment history.
- **Operate** — investigations correlating logs, metrics, queues, Step Functions history, and recent deployments into evidence-backed findings; optional continuous monitoring capped by AI usage budgets.
- **Optimize** — seven deterministic checks across cost, performance, reliability, observability, and security (deprecated Lambda runtimes, unauthenticated API routes), with generated corrections handed to Deploy as Change Plans.

### Known limitations

- Verified by automated tests and `cdk synth`; end-to-end verification on a real AWS account is tracked in `docs/roadmap.md`.
- No CLI yet; GitHub repository integration is deferred (ADR 016).
- Custom domains require `us-east-1`.

[0.1.1]: https://github.com/Alejo2075/zerverless/releases/tag/v0.1.1
[0.1.0]: https://github.com/Alejo2075/zerverless/releases/tag/v0.1.0
