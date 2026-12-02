# Self-Hosting Zerverless

Zerverless runs entirely in an AWS account you own (ADR 036). This guide takes a fresh clone to a working installation.

## How an installation looks

```text
Installation account (one per stage)                  Connected workload accounts
┌───────────────────────────────────────────┐         ┌──────────────────────────┐
│ CloudFront + S3 ── console (apps/platform)│         │ read role                │
│ Cognito ── Hosted UI, PreSignUp gate      │  STS    │ deploy role (optional)   │
│ API Gateway ── six services (Lambda)      │ ──────► │ (from the connection     │
│ DynamoDB, S3, EventBridge, Step Functions │         │  CloudFormation template)│
│ CodeBuild (validation + deployments)      │         └──────────────────────────┘
│ Bedrock (Anthropic Claude)                │
└───────────────────────────────────────────┘
```

The installation account can also be one of the workload accounts, but a dedicated account is recommended.

## Prerequisites

- Node.js 22 and pnpm 9 (`corepack enable`).
- AWS CLI credentials for the installation account, with permission to deploy CloudFormation/CDK.
- The account/region bootstrapped for CDK: `npx cdk bootstrap aws://<account>/<region>`.
- Bedrock model access for the Anthropic Claude models you configure (Bedrock console → Model access). The defaults are Claude Haiku 4.5 for `dev` and Claude Opus/Sonnet 5 for `prod`, through `us.` cross-region inference profiles — use a US region or override the model ids (see below).

## 1. Configure

```bash
pnpm install
cp zerverless.config.example.json zerverless.config.json
```

`zerverless.config.json` is gitignored. Each key under `stages` (`dev`, `prod`) is optional; anything you leave out gets a default.

| Key | Default | Meaning |
|---|---|---|
| `account` | `CDK_DEFAULT_ACCOUNT` | Installation account id |
| `region` | `CDK_DEFAULT_REGION` or `us-east-1` | Installation region |
| `signUp.mode` | `invite-only` | `open` disables the sign-up gate |
| `signUp.adminEmails` | `[]` | Emails that may always sign up — **add yourself** |
| `signUp.allowedEmailDomains` | `[]` | Domains whose emails may sign up (e.g. `example.com`) |
| `domain` | none | Custom domain (see step 4); without it, AWS-generated domains are used |
| `authDomainPrefix` | `zerverless-<stage>-<account>` | Cognito prefix domain when there is no custom domain; must be globally unique per region |
| `email` | none | SES sender for invitation emails (see step 5) |
| `localDevOrigins` | `["http://localhost:5173"]` in dev, `[]` in prod | Extra origins allowed for OAuth callbacks and API CORS |
| `bedrock.planningModelId` / `codegenModelId` / `analysisModelId` | per stage | Bedrock inference profile ids |

`prod` retains data (DynamoDB, S3, Cognito) on stack deletion and enables termination protection; `dev` does not.

## 2. Deploy

```bash
export AWS_PROFILE=<your-profile>
STAGE=dev pnpm infra:diff     # read it
STAGE=dev pnpm infra:deploy
```

`infra:deploy` builds the repository and runs `cdk deploy --all`. The console's endpoints are written to `/config.json` at deploy time, so a single deploy is enough — no second pass to fill in URLs.

The `zerverless-platform-<stage>` stack outputs `PlatformUrl`.

## 3. First sign-in

1. Open `PlatformUrl` and choose **Sign up** on the Hosted UI with an email listed in `signUp.adminEmails` (or in an allowed domain).
2. Confirm the email code Cognito sends.
3. Create a workspace. You are its owner.
4. Invite teammates from **Members**. An invitee can sign up with the invited email even in `invite-only` mode; the membership is granted automatically on confirmation.

Cognito sends verification emails from its default sender, which is limited to a small daily quota. For more than a handful of users, configure [Cognito to use SES](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html).

## 4. Custom domain (optional)

Requirements: a Route 53 public hosted zone in the installation account, and an **A record at the zone apex** (Cognito custom domains require the parent domain to resolve).

```json
"domain": {
  "hostedZoneId": "Z0123456789ABCDEFGHIJ",
  "zoneName": "example.com",
  "platformSubdomain": "app",
  "apiSubdomain": "api",
  "authSubdomain": "auth"
}
```

The deploy creates a wildcard certificate and serves the console at `app.<zone>`, the API at `api.<zone>`, and the Hosted UI at `auth.<zone>`. The installation must be in `us-east-1` to use a custom domain, because Cognito and CloudFront require the certificate there.

## 5. Invitation emails (optional)

Without `email`, invitations work but nobody is emailed — share the console URL with the invitee yourself.

```json
"email": { "fromAddress": "no-reply@example.com", "identity": "address" }
```

- `address` — SES verifies the address itself; click the link SES emails to it.
- `domain` — verifies the whole `domain.zoneName` with DKIM records in your hosted zone (requires `domain`).
- `existing` — the identity is already verified in this account; only send permission is granted.

New SES accounts are in the sandbox: they can only send to verified recipients until you [request production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html).

## 6. Connect a workload account

In a project environment, choose **Connect AWS account**. The console opens a CloudFormation quick-create link for the connection template (published to a public S3 bucket by the installation); it creates a read role and, optionally, a deployment role that trust **your installation's account** only. The deployment role requires the workload account to be CDK-bootstrapped (ADR 015).

## AI usage and cost

All Bedrock usage is billed to the installation account. Generation and Change Plans show an estimate before running, and continuous monitoring is capped per configuration by an AI usage budget. For an account-wide cap, create an [AWS Budget](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) filtered to Amazon Bedrock.

## Upgrading

```bash
git pull
pnpm install
STAGE=prod pnpm infra:diff
STAGE=prod pnpm infra:deploy
```

Read the release notes and the diff first. Changes that replace stateful resources are called out in the release notes.

## Uninstalling

```bash
STAGE=dev pnpm --filter @zerverless/infrastructure destroy
```

For `prod`, disable termination protection on each stack first; retained resources (DynamoDB table, Cognito user pool, artifact buckets) must be deleted by hand.

## Local console development

Copy `apps/platform/.env.example` to `apps/platform/.env.local`, fill it from the stage's SSM parameters (`/zerverless/<stage>/…`), and run `pnpm --filter @zerverless/platform dev`. The stage must include `http://localhost:5173` in `localDevOrigins`.

## Security checklist

- Use a dedicated AWS account per installation stage, inside AWS Organizations if you have it.
- Enable MFA on the root user and CloudTrail in the account.
- Keep `signUp.mode` as `invite-only`, and keep `adminEmails`/`allowedEmailDomains` tight.
- Require TOTP MFA for users with approval or deployment permissions (Cognito supports optional TOTP out of the box).
- Review the connection template before launching it in a workload account; grant the deployment role only where you intend to deploy.
- Set an AWS Budget alert on the installation account.

## Getting help

Open an issue on GitHub. For hands-on setup, operation, or extension, the Zerverless consultancy offers support engagements — [zerverless.com](https://zerverless.com).
