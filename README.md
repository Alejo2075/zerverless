<div align="center">

<img src="brand/logos/horizontal/logo-horizontal-red-on-white.png" alt="Zerverless" width="760">

<br><br>

**Build, run, and improve AWS serverless apps with AI — in your own AWS account.**

<a href="https://github.com/Alejo2075/zerverless/releases"><img alt="Release" src="https://img.shields.io/github/v/release/Alejo2075/zerverless?style=flat-square&color=F62500&labelColor=111111&label=release"></a>
<a href="https://github.com/Alejo2075/zerverless/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Alejo2075/zerverless/ci.yml?branch=main&style=flat-square&labelColor=111111&label=CI"></a>
<a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-F62500?style=flat-square&labelColor=111111"></a>
<a href="docs/self-hosting.md"><img alt="Self-hosted" src="https://img.shields.io/badge/deploy-self--hosted-F62500?style=flat-square&labelColor=111111"></a>
<img alt="Cloud: AWS" src="https://img.shields.io/badge/cloud-AWS-F62500?style=flat-square&labelColor=111111">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-F62500?style=flat-square&logo=typescript&logoColor=white&labelColor=111111">

</div>

---

## What is Zerverless?

Zerverless is a free, open-source tool that helps you **create**, **understand**, and **improve** serverless applications on AWS (Lambda, API Gateway, DynamoDB, and friends).

You install it once in your own AWS account. Then you use its web console to:

- **Create** a new app by describing it in plain English.
- **See** everything that is running in your AWS accounts and how it connects.
- **Find problems** — errors, high costs, security gaps — with clear explanations.
- **Fix them** with changes the AI prepares for you.

**Nothing changes in AWS until you approve it.** Every change is shown to you first as a *Change Plan*: what will change, why, and what it costs. You click **Approve**, or you don't.

## How it works

1. **Install** Zerverless in your AWS account with a few commands.
2. **Sign in** to the Zerverless console it creates for you.
3. **Connect** the AWS account where your apps live (a template creates a safe read-only role).
4. **Create or explore:** describe a new app, or look at what you already have running.
5. **Review** the Change Plan Zerverless prepares.
6. **Approve** — Zerverless deploys it and checks that it worked.

That's it. Your data never leaves your AWS account.

## What you need

- An **AWS account** where you can deploy (admin access is easiest).
- **Node.js 22** and **pnpm 9** on your computer.
- The **AWS CLI** signed in to that account.
- **Amazon Bedrock** access to Anthropic Claude models — enable it once in the [Bedrock console](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html).

## Install

**1. Download Zerverless**

```bash
git clone https://github.com/Alejo2075/zerverless.git
cd zerverless
pnpm install
```

**2. Prepare your AWS account** (only the first time)

```bash
npx cdk bootstrap aws://<your-account-id>/us-east-1
```

**3. Create your config file**

```bash
cp zerverless.config.example.json zerverless.config.json
```

Open `zerverless.config.json` and set three things under `dev`: your **account id**, your **region**, and **your email** in `adminEmails`. You can delete the `prod` section for now.

```json
{
  "stages": {
    "dev": {
      "account": "123456789012",
      "region": "us-east-1",
      "signUp": { "adminEmails": ["you@example.com"] }
    }
  }
}
```

**4. Deploy**

```bash
STAGE=dev pnpm infra:deploy
```

When it finishes, it prints a **`PlatformUrl`**. That is your Zerverless console.

## Use it

1. **Open the `PlatformUrl`** and choose **Sign up** with the email you put in `adminEmails`.
2. **Create a workspace and a project.** A project is one app; it has a `dev` and a `prod` environment.
3. **Connect AWS:** go to **AWS accounts** → **Connect AWS account** and launch the template AWS opens for you (read-only, or read + deploy if you want Zerverless to deploy for you). Then assign that account to your project's environment.
4. **Then pick what you need:**
   - **Create** — describe your app in the chat. Zerverless writes the code and checks that it builds and passes its tests.
   - **Architecture** — see every resource in the account and how they connect.
   - **Operate** — investigate an error and get the likely cause and next steps.
   - **Optimize** — run checks for cost, security, and reliability, and get ready-made fixes.
5. **Review and approve the Change Plan** (under **Change Plans**). You see exactly what will change. Approve, and Zerverless deploys it and verifies the result. You can always redeploy a previous version.

Invite teammates from **Members**. Only people you invite (or emails you allow in the config) can sign up.

## Good to know

- **Cost:** Zerverless is free. You only pay AWS for what it uses in your account — mostly Bedrock AI calls, plus small amounts of Lambda, DynamoDB, and CodeBuild.
- **Security:** no long-lived AWS keys are stored. Zerverless uses temporary credentials, and read and deploy access are separate.
- **Custom domain, emails, production setup:** see the [self-hosting guide](docs/self-hosting.md).
- **Remove it:** `STAGE=dev pnpm --filter @zerverless/infrastructure destroy`.

## Project status

Version **0.1.0**. Everything is built and tested automatically, and some parts (Create, Deploy, Operate, Optimize) are still being verified end to end on real AWS accounts. See the [roadmap](docs/roadmap.md) and [changelog](CHANGELOG.md).

## Learn more

- [Self-hosting guide](docs/self-hosting.md) — full setup and configuration
- [Architecture](docs/architecture.md) — how it is built
- [Contributing](CONTRIBUTING.md) — help improve Zerverless
- [Security policy](SECURITY.md) — report a vulnerability privately

Need help setting it up? Zerverless is built by [**Zerverless**](https://zerverless.com), an AWS serverless consultancy — [get in touch](https://zerverless.com/contact/).

## License

[Apache 2.0](LICENSE). The Zerverless name and logo are trademarks of Zerverless LLC ([NOTICE](NOTICE)).
