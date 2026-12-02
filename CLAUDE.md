# Zerverless

Open-source (Apache-2.0), self-hosted, AI-powered engine for creating, operating, and optimizing AWS serverless applications. Maintained by the Zerverless consultancy, whose website lives in a separate repository (`Zerverless/zerverless-website`) — never add marketing-site code here. Full product definition: `docs/product.md`.

## Source of Truth

Each topic has exactly one authoritative document. Read it before touching related work — don't re-derive or duplicate its content elsewhere, and if you change something it covers, update that document rather than leaving a second copy to drift.

| Topic | Source |
|---|---|
| Product scope, behavior, cost model | `docs/product.md` |
| Technical architecture, domain model, services | `docs/architecture.md` |
| Development phase order | `docs/roadmap.md` |
| Development practices, commands, testing, security | `docs/development.md` |
| Installing and operating an installation | `docs/self-hosting.md` |
| Visual and interaction rules (console) | `docs/design-system.md` |
| Accepted long-term decisions | `docs/decisions/` (ADR 001–036) |
| Official logos, colors, typography | `brand/` |
| Repo introduction, contributing, security | `README.md`, `CONTRIBUTING.md`, `SECURITY.md` |

## Current Repository State

- `apps/platform` (Vite + React + Cloudscape). It reads `/config.json` at runtime (written by `PlatformAssetsStack`); `VITE_*` variables only for local dev.
- Six services: `identity`, `connections`, `discovery`, `generation`, `deployment`, `insights`. There is no `services/billing` and there will not be one (ADR 036).
- `packages/`: `domain`, `contracts`, `validation`, `config`, `observability`, `aws`, `auth`, `http`, `testing`, `sdk`, `brand`, `workload-model`, `blueprints`, `checks`, `agent`.
- `infrastructure/` — CDK app configured by a gitignored `zerverless.config.json` (`infrastructure/config/stage.ts` validates it). Deploy with `STAGE=dev|prod pnpm infra:deploy`.
- No `apps/cli`, no `tests/` (end-to-end), no `tools/` yet.

Phases 1–5 are done. Create, Deploy, Operate, Optimize, Self-host, and Release are implemented and covered by automated tests (🟡 in `docs/roadmap.md`) but not yet verified end to end on a real AWS account. Public repository: `github.com/Alejo2075/zerverless` (v0.1.0). See `CHANGELOG.md`.

## Non-Negotiables

From accepted ADRs (`docs/decisions/`). These apply regardless of the task:

- AWS only, no other cloud provider (ADR 001).
- AWS CDK is the only supported IaC framework (ADR 002).
- TypeScript-first for backend, Lambda, CDK, CLI, and shared packages (ADR 003).
- Never store permanent AWS credentials for connected accounts — cross-account IAM roles with temporary STS credentials only; read and deployment roles stay separate (ADR 004).
- Every deployment requires explicit user approval — never automate deployment or rollback (ADR 005).
- The deployment runner is AWS CodeBuild, not Lambda or self-managed Fargate (ADR 006).
- One shared single-table DynamoDB design across all backend services; each entity type has exactly one owning service for writes (ADR 007).
- Self-hosted only, no billing, nothing installation-specific in the repo (account ids, domains, emails, CloudFront URLs go in `zerverless.config.json`) (ADR 036).
- Sign-up is invite-only by default (PreSignUp trigger) — don't weaken that default (ADR 036).
- Never commit secrets, `.env` files with real values, or `zerverless.config.json`.

## Terminology

Use **Change Plan** for the reviewable, AI-generated set of proposed modifications — never "change proposal" or "change request." Definition and fields: `docs/product.md` → Change Plans, `docs/architecture.md` → Domain Model.

"Credits" in code (`creditBudgetPerRun`, `creditsUsed`) are internal AI usage units, not money; call them "AI usage budget" in UI and docs.

## Working in This Repo

- Follow `docs/development.md` for branches, commits (Conventional Commits, English, imperative subject), PR content, and code style.
- Write an ADR in `docs/decisions/` before a decision that affects multiple packages, is hard to reverse, or changes a security or data-model boundary — see `docs/development.md` → Architecture Decisions for the exact bar.
- pnpm + Turborepo monorepo.
