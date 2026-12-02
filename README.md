# Zerverless

> Create, operate, and optimize AWS serverless applications from one place — in your own AWS account.

Zerverless is an open-source, self-hosted, AI-powered engine for AWS serverless. You deploy it with AWS CDK into your own AWS account, connect the accounts you want it to work on, and it:

- **Creates** new serverless applications from a conversation — architecture, AWS CDK, TypeScript Lambda code, tests — validated with a real `tsc` + `cdk synth` before you see them.
- **Discovers** what is running in connected accounts: resource inventory, workload model, relationships, and CloudFormation drift.
- **Operates**: investigates issues by correlating logs, metrics, errors, and deployments, with evidence.
- **Optimizes**: finds cost, security, reliability, and performance issues and generates corrections.
- **Deploys safely**: every change is a **Change Plan** you review and approve. Nothing reaches AWS without explicit approval.

Built and maintained by [Zerverless](https://zerverless.com), an AWS serverless consultancy. We use it in our engagements and offer setup and support for teams that want help running it.

## Principles

- **Your account, your data.** Everything — data, telemetry, Bedrock usage — stays in the installation's AWS account. There is no hosted service and no telemetry back to us.
- **No permanent credentials.** Connected accounts trust the installation through cross-account IAM roles with temporary STS credentials; read and deployment roles are separate.
- **Human approval.** Deployments and rollbacks are never automated.
- **AWS-native.** AWS CDK and TypeScript only. Generated code is yours.

## Quick start

Requirements: Node.js 22, pnpm 9, AWS CLI credentials for the target account, a [CDK-bootstrapped](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping.html) account/region, and Bedrock model access enabled for Anthropic Claude.

```bash
git clone https://github.com/Alejo2075/zerverless.git
cd zerverless
pnpm install
cp zerverless.config.example.json zerverless.config.json   # set account, region, signUp.adminEmails
STAGE=dev pnpm infra:diff
STAGE=dev pnpm infra:deploy
```

Open the `PlatformUrl` output, sign up with an admin email, and create your first workspace. The full walkthrough — custom domains, invitation emails, Bedrock models, upgrades — is in [`docs/self-hosting.md`](docs/self-hosting.md).

## Repository

| Path | What it is |
|---|---|
| `apps/platform` | Console — Vite + React + Cloudscape |
| `services/` | Six backend services: `identity`, `connections`, `discovery`, `generation`, `deployment`, `insights` |
| `packages/` | Shared domain, contracts, SDK, AWS adapters, workload model, checks, blueprints, agent, … |
| `infrastructure/` | AWS CDK app that deploys an installation |
| `docs/` | Product, architecture, roadmap, development guide, self-hosting guide, ADRs |

## Contributing

Contributions are welcome — see [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [`SECURITY.md`](SECURITY.md).

## License

[Apache License 2.0](LICENSE). The Zerverless name and logos are trademarks of Zerverless LLC — see [`NOTICE`](NOTICE).
