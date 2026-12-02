# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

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

[0.1.0]: https://github.com/Alejo2075/zerverless/releases/tag/v0.1.0
