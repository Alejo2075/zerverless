<div align="center">

<h1>
  <a href="https://github.com/Alejo2075/zerverless">
    <img src="brand/logos/horizontal/logo-horizontal-red-on-white.png" alt="Zerverless" width="460">
  </a>
</h1>

**Create, operate, and optimize AWS serverless applications — in your own AWS account.**<br>
An open-source, self-hosted AI engine where every change is a Change Plan you approve.

<p>
  <a href="https://github.com/Alejo2075/zerverless/releases"><img alt="Release" src="https://img.shields.io/github/v/release/Alejo2075/zerverless?style=flat-square&color=F62500&labelColor=111111&label=release"></a>
  <a href="https://github.com/Alejo2075/zerverless/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Alejo2075/zerverless/ci.yml?branch=main&style=flat-square&labelColor=111111&label=CI"></a>
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-F62500?style=flat-square&labelColor=111111"></a>
  <a href="docs/self-hosting.md"><img alt="Self-hosted" src="https://img.shields.io/badge/deploy-self--hosted-F62500?style=flat-square&labelColor=111111"></a>
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-F62500?style=flat-square&labelColor=111111"></a>
</p>
<p>
  <img alt="Cloud: AWS" src="https://img.shields.io/badge/cloud-AWS-F62500?style=flat-square&labelColor=111111">
  <img alt="IaC: AWS CDK" src="https://img.shields.io/badge/IaC-AWS%20CDK-F62500?style=flat-square&labelColor=111111">
  <img alt="TypeScript 5" src="https://img.shields.io/badge/TypeScript-5-F62500?style=flat-square&logo=typescript&logoColor=white&labelColor=111111">
  <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-F62500?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=111111">
  <img alt="pnpm 9" src="https://img.shields.io/badge/pnpm-9-F62500?style=flat-square&logo=pnpm&logoColor=white&labelColor=111111">
  <img alt="AI: Amazon Bedrock" src="https://img.shields.io/badge/AI-Amazon%20Bedrock-F62500?style=flat-square&labelColor=111111">
</p>

[Quick start](#quick-start) · [How it works](#how-it-works) · [Features](#features) · [Self-hosting guide](docs/self-hosting.md) · [Architecture](docs/architecture.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)

</div>

---

## Why Zerverless

Serverless removes servers, not complexity. Architecture, IAM, events, observability, and cost become the hard part — and they end up spread across consoles, repositories, and people's heads.

Zerverless brings the whole lifecycle of an AWS serverless application into one place:

- **Create** a new application from a conversation, or **connect** the AWS accounts you already run.
- **Discover** what is actually deployed and how it fits together.
- **Operate** with investigations that explain incidents from logs, metrics, and deployments.
- **Optimize** with evidence-backed checks and generated fixes.
- **Deploy** every change through a reviewable **Change Plan** that a human approves.

It runs **entirely in your AWS account**. There is no hosted service, no telemetry sent anywhere, and no lock-in: generated code is plain AWS CDK and TypeScript that you own.

## Principles

| Principle | What it means |
|---|---|
| **Your account, your data** | Data, telemetry, and Bedrock usage stay in the installation's AWS account. |
| **No permanent credentials** | Connected accounts trust the installation through cross-account IAM roles with temporary STS credentials. Read and deploy roles are separate. |
| **Human approval, always** | Nothing is deployed — or rolled back — without an explicit, role-checked approval. |
| **AWS-native** | AWS CDK and TypeScript only. No proprietary runtime between you and AWS. |
| **Evidence over guesses** | Findings separate facts, hypotheses, and uncertainty, and link to the resources behind them. |

## How it works

```mermaid
flowchart LR
    A[Create or Connect]:::brand --> B[Discover]
    B --> C[Operate / Optimize]
    C --> D[Change Plan]:::brand
    D --> E{Review}
    E -- approve --> F[Deploy with CodeBuild]
    E -- reject --> C
    F --> G[Verify]:::brand
    G --> B

    classDef default fill:#FFFFFF,stroke:#111111,color:#111111
    classDef brand fill:#F62500,stroke:#111111,color:#FFFFFF
```

Every path into a connected AWS account — from Create, Operate, or Optimize — goes through the same Change Plan lifecycle:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> validating
    validating --> ready_for_review: typecheck + tests + cdk synth
    validating --> failed
    ready_for_review --> approved: explicit, role-checked approval
    ready_for_review --> rejected
    approved --> deploying: CodeBuild runs cdk diff + cdk deploy
    deploying --> verifying: check every stack
    deploying --> failed
    verifying --> completed
    verifying --> failed: with recovery guidance
    completed --> [*]
```

A completed Change Plan can be **redeployed** later to return an environment to a known-good version.

## Features

### Create
- Chat-driven requirements with **Amazon Bedrock** (Anthropic Claude through the Converse API with tool use).
- AI-generated projects: architecture, AWS CDK app, TypeScript Lambda handlers, tests, and README.
- Real validation in CodeBuild before you see a project: `npm install`, `tsc --noEmit`, the generated tests, and `cdk synth`.
- Download the project, or turn it into a Change Plan and deploy it.

### Connect and Discover
- One CloudFormation template per connected account creates a **read** role and an optional **deploy** role, both trusting only your installation.
- Inventory of **Lambda, API Gateway, DynamoDB, SQS, SNS, EventBridge, Step Functions, S3, Cognito, and CloudWatch**.
- A workload model with relationships between resources, plus CloudFormation **drift** detection.

### Operate
- Investigations that correlate CloudWatch logs and metrics, SQS queue state, Step Functions history, and recent deployments.
- Findings that distinguish facts, hypotheses, and probable causes, with practical next steps.
- Optional **continuous monitoring** on a schedule, capped by an AI usage budget so Bedrock spend stays predictable.

### Optimize
Deterministic checks — AI writes the explanation, but never decides whether a check fires:

| Check | Category |
|---|---|
| Lambda over-provisioned memory | Cost |
| Lambda at minimum memory (slow cold starts) | Performance |
| SQS queue without a dead-letter queue | Reliability |
| CloudWatch log group without retention | Observability |
| Lambda on a deprecated runtime | Security |
| API routes without authorization | Security |
| Resources missing required tags | Security (governance) |

Corrections are generated, validated, and handed to Deploy as Change Plans. Nothing is applied automatically.

### Deploy
- Change Plans with exact diffs, affected resources, IAM changes, cost and AI-usage estimates, and validation results.
- Approval rules per environment (production requires an admin), checked again at execution time.
- An isolated **AWS CodeBuild** runner with temporary credentials, `cdk diff` before `cdk deploy`, and post-deployment verification of every stack.
- Automatic completion or failure with recovery guidance, deployment history, and redeploy of a completed plan.

### Self-hosting
- One config file (`zerverless.config.json`) and one command per stage.
- **Invite-only sign-up** by default: admins, allowed email domains, or pending invitations.
- Optional custom domain and optional SES sender for invitation emails.
- The console reads its endpoints at runtime, so one build works for any installation.

## Quick start

**Requirements:** Node.js 22, pnpm 9, AWS CLI credentials for the installation account, a [CDK-bootstrapped](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping.html) account and region, and [Bedrock model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html) for Anthropic Claude.

```bash
git clone https://github.com/Alejo2075/zerverless.git
cd zerverless
pnpm install

cp zerverless.config.example.json zerverless.config.json
# edit: account, region, and signUp.adminEmails (your email)

export AWS_PROFILE=<your-profile>
STAGE=dev pnpm infra:diff     # always read the diff first
STAGE=dev pnpm infra:deploy
```

Open the `PlatformUrl` stack output, **sign up with the admin email**, create a workspace, and connect your first AWS account.

<details>
<summary><strong>Minimal <code>zerverless.config.json</code></strong></summary>

```json
{
  "stages": {
    "dev": {
      "account": "111111111111",
      "region": "us-east-1",
      "signUp": { "mode": "invite-only", "adminEmails": ["you@example.com"] }
    }
  }
}
```

Every key is optional and documented in the [self-hosting guide](docs/self-hosting.md#1-configure): custom domains, invitation emails, Bedrock model ids, and more.

</details>

## Architecture

```mermaid
flowchart TB
    subgraph installation["Your installation account"]
        console["Console<br/>CloudFront + S3"]:::brand
        cognito["Cognito<br/>invite-only sign-up"]
        api["API Gateway"]
        subgraph services["Six services on Lambda"]
            identity[identity]
            connections[connections]
            discovery[discovery]
            generation[generation]
            deployment[deployment]:::brand
            insights[insights]
        end
        data[("DynamoDB<br/>single table")]
        runner["CodeBuild<br/>validate + deploy"]
        bedrock["Amazon Bedrock"]
    end
    subgraph workloads["Connected AWS accounts"]
        read["Read role"]
        deploy["Deploy role"]
    end

    console --> api
    cognito --> api
    api --> services
    services --> data
    generation --> bedrock
    insights --> bedrock
    discovery -- STS --> read
    insights -- STS --> read
    deployment --> runner
    runner -- STS --> deploy

    classDef default fill:#FFFFFF,stroke:#111111,color:#111111
    classDef brand fill:#F62500,stroke:#111111,color:#FFFFFF
```

| Layer | Technology |
|---|---|
| Console | React, Vite, AWS Cloudscape, TanStack Router and Query |
| Backend | TypeScript on AWS Lambda (Node.js 22, arm64), API Gateway HTTP API, Step Functions, EventBridge |
| Data | Amazon DynamoDB (single-table design), Amazon S3 |
| AI | Amazon Bedrock (Anthropic Claude) |
| Deployments | AWS CodeBuild running AWS CDK |
| Identity | Amazon Cognito Hosted UI with a PreSignUp gate |
| Infrastructure | AWS CDK v2 (TypeScript) |

More in [`docs/architecture.md`](docs/architecture.md) and the 36 architecture decision records in [`docs/decisions/`](docs/decisions/).

## Project status

Zerverless is at **v0.1.0**. Onboarding, AWS connections, and Discover were completed and deployed before the open-source release. Create, Deploy, Operate, Optimize, and self-hosting are implemented and covered by automated tests (unit, contract, infrastructure assertions, and `cdk synth` in CI), and are pending end-to-end verification on a real AWS account. Progress is tracked in the [roadmap](docs/roadmap.md) and the [changelog](CHANGELOG.md).

Known limitations: there is no CLI yet, GitHub repository integration is deferred, and custom domains require `us-east-1`.

## Repository layout

```text
apps/platform/     Console (Vite + React + Cloudscape)
services/          identity · connections · discovery · generation · deployment · insights
packages/          domain · contracts · sdk · aws · workload-model · checks · blueprints · agent · …
infrastructure/    AWS CDK app that deploys an installation
docs/              product · architecture · roadmap · self-hosting · development · ADRs
brand/             logos, colors, typography
```

## Development

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test   # ~500 tests across the monorepo
pnpm build
CDK_DEFAULT_ACCOUNT=123456789012 pnpm --filter @zerverless/infrastructure synth   # no AWS access needed
```

Conventions, testing rules, and the architecture-decision process are in [`docs/development.md`](docs/development.md).

## Documentation

| Document | What's inside |
|---|---|
| [Self-hosting guide](docs/self-hosting.md) | Install, configure, domains, email, upgrades, security checklist |
| [Product](docs/product.md) | Scope, concepts, Change Plans, cost model |
| [Architecture](docs/architecture.md) | Services, domain model, security, deployment lifecycle |
| [Roadmap](docs/roadmap.md) | Phases and their completion criteria |
| [Development](docs/development.md) | Commands, conventions, testing |
| [Decisions](docs/decisions/) | Architecture decision records (ADR 001–036) |

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md), open an issue for anything larger than a small fix, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately, as described in [`SECURITY.md`](SECURITY.md).

## Support

Zerverless is built and maintained by [**Zerverless**](https://zerverless.com), an AWS serverless consultancy. We use it in client engagements and offer setup, extension, and support for teams that want to run it — [get in touch](https://zerverless.com/contact/).

## License

[Apache License 2.0](LICENSE). The Zerverless name and logos are trademarks of Zerverless LLC — see [`NOTICE`](NOTICE).
