# ADR 036: Open-Source, Self-Hosted Engine; Website Moves to the Consultancy

## Status

Accepted — 2026-12-01

## Context

Zerverless was designed as a multi-tenant SaaS: public self-sign-up, plans and credits (`services/billing`, the Monetize phase), a marketing site in the same repository, and one CDK app with hardcoded account ids, domains, and CloudFront URLs for the operator's own `dev`/`prod`.

The business changed. Zerverless is now an **AWS serverless consultancy**, and the engine is released as **open source** under the same brand, to be used by the consultancy in engagements and by anyone else on their own AWS accounts.

## Decision

1. **License and repository.** The engine is published as a new public repository, `Alejo2075/zerverless`, starting from a clean history (the private pre-split repository keeps the full history), relicensed from proprietary to **Apache-2.0**. Brand assets remain trademarks (`NOTICE`).
2. **Website out.** `apps/site`, its contact-form Lambda, `SiteStack`, and `ContactFormStack` move to the consultancy's own repository (`Zerverless/zerverless-website`). The customer connection templates move from `apps/site/public/templates/` to `infrastructure/customer-templates/published/`.
3. **Self-hosted only.** Every installation runs the whole system in one AWS account/region its operator owns. There is no hosted, multi-tenant offering. Connected workload accounts trust the installation's account (ADR 004/014 unchanged).
4. **No billing.** `services/billing` and the Monetize phase are dropped; the backend is six services (amends ADR 008). Costs are the operator's own AWS bill. Monitoring keeps its budget (ADR 032), reframed as an **AI usage budget** in internal units, not money. Field names (`creditBudgetPerRun`, `creditsUsed`, …) are kept so existing data stays valid.
5. **Installation config.** All installation-specific values live in a gitignored `zerverless.config.json` (example committed), validated by `infrastructure/config/stage.ts`: account, region, optional domain, Cognito prefix domain, sign-up policy, optional email sender, Bedrock model ids. Deploy scripts no longer pin AWS profiles or accounts; `STAGE=dev|prod pnpm infra:deploy`.
6. **Invite-only sign-up.** A Cognito PreSignUp trigger allows sign-up only for `signUp.adminEmails`, `signUp.allowedEmailDomains`, emails with a pending unexpired invitation, and users created by an AWS administrator. `signUp.mode: "open"` disables the gate. Workspaces remain the unit of collaboration inside an installation.
7. **Optional invitation email.** `IdentityServiceStack` owns its own optional SES identity (`address`, `domain`, or `existing`); without one, invitations are created but not emailed.
8. **Runtime console config.** `PlatformStack` now only creates hosting (bucket + CloudFront) and deploys first; its URL feeds Cognito's callback/logout URLs and the API's CORS. A new `PlatformAssetsStack` uploads the build plus a `/config.json` built from other stacks' outputs. The console reads it at startup, so one build fits any installation and a first deploy needs no second pass. Local dev still uses `VITE_*` variables.
9. **Globally unique defaults.** The Cognito prefix domain defaults to `zerverless-<stage>-<account>`; custom domains require `us-east-1` (one certificate serves CloudFront, Cognito, and API Gateway).

## Consequences

### Positive

- Anyone can install Zerverless with one config file and one deploy; nothing installation-specific remains in the repository.
- Data, telemetry, and AI usage never leave the operator's account — a simpler security and privacy story.
- The consultancy can run one installation with one workspace per client.

### Negative

- No revenue from the engine itself; the business model is consulting and support.
- Each operator must enable Bedrock model access, bootstrap CDK, and manage their own SES/Cognito email limits.
- Existing deployments of the pre-split app change shape: `SiteStack`/`ContactFormStack` are no longer declared here (the website repository adopts them), `zerverless-identity-service-<stage>` stops importing the contact-form SES identity, and `DnsStack` drops the site certificate. Deploy the engine before the website (see the website repository's `docs/runbooks/cutover.md`). An existing installation that wants to keep its Cognito domain must set `authDomainPrefix` to the old value (`zerverless-auth-<stage>`).

## Amends

ADR 008 (seven → six services), ADR 012 (only `apps/platform` is hosted here; hosting split from assets), ADR 013 (moved to the website repository), ADR 022/035 (no billing gate will ever exist), ADR 032 (credits are usage units, not money).
