# Zerverless Development Guide

## Purpose

This document defines how Zerverless is developed, reviewed, tested, and maintained.

Product behavior belongs in `docs/product.md`.  
Technical structure belongs in `docs/architecture.md`.  
Development order belongs in `docs/roadmap.md`.  
Accepted decisions belong in `docs/decisions/`.

## Development Principles

- Keep changes small and focused.
- Prefer simple solutions over premature abstraction.
- Keep business logic independent from frameworks and AWS SDK details.
- Reuse shared packages instead of duplicating logic.
- Do not introduce dependencies without a clear reason.
- Do not mix unrelated refactors with feature work.
- Keep documentation aligned with the implementation.
- Never commit secrets or production credentials.
- Validate every change before merge.

## Local Requirements

Required tools:

- Node.js LTS
- pnpm
- Git
- AWS CLI
- AWS CDK CLI

Exact supported versions must be defined in the repository configuration.

## Package Management

Zerverless uses `pnpm`.

Rules:

- Use `pnpm` for all workspace commands.
- Do not use `npm install` or `yarn`.
- Commit the lockfile.
- Review dependency changes carefully.
- Prefer workspace packages for shared internal code.
- Avoid duplicate dependencies across packages when possible.

## Environment Setup

Install dependencies:

```bash
pnpm install
```

Copy the example environment file when available:

```bash
cp .env.example .env.local
```

Never commit local environment files.

Environment-specific values must be provided through approved configuration or secret-management systems.

## Common Commands

The final commands may evolve as the monorepo is created, but the repository should expose consistent root-level commands.

```bash
pnpm dev
pnpm build
pnpm lint
pnpm format
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
```

These commands run through Turborepo (see `docs/architecture.md` → Repository Architecture), which only rebuilds, retests, or redeploys the apps, services, and packages actually affected by a change. Scope a command to one app or service with Turborepo's filter flag instead of running it across the whole monorepo.

Infrastructure commands deploy an installation configured by `zerverless.config.json` (gitignored; copy `zerverless.config.example.json`). Select the stage with `STAGE` and the AWS credentials with your own `AWS_PROFILE` — nothing in the repository pins an account (ADR 036):

```bash
STAGE=dev pnpm infra:synth     # builds everything, then cdk synth
STAGE=dev pnpm infra:diff      # always read the diff first
STAGE=dev pnpm infra:deploy    # cdk deploy --all --require-approval broadening
```

`config.account` must match the account of the active credentials; if it is omitted, `CDK_DEFAULT_ACCOUNT` is used. See `docs/self-hosting.md` for the full first-install walkthrough.

## Environment Variables

Rules:

- Keep a committed `.env.example` with required variable names.
- Validate required environment variables at startup.
- Separate public browser variables from server-only variables, prefixed per the framework's convention.
- Do not expose AWS credentials to browser applications.
- Use managed secret storage for deployed environments.

## Branches

The default branch is:

```text
main
```

Create short-lived branches from `main`.

Recommended naming:

```text
feature/<description>   e.g. feature/aws-account-connection
fix/<description>       e.g. fix/workspace-role-validation
docs/<description>      e.g. docs/update-product-scope
chore/<description>     e.g. chore/configure-typescript
refactor/<description>
test/<description>
```

Rules:

- Keep branches focused on one objective.
- Rebase or update from `main` before merge when necessary.
- Delete merged branches.
- Do not keep long-lived environment branches unless a documented decision requires them.

### How branches reach dev and prod

There is no `dev` branch and no `prod` branch. Every change reaches both AWS
stages through `main`, not by which branch it lives on:

```text
feature/<description> → PR into main
  → CI validates (lint/typecheck/test/build) — no AWS access, nothing deploys
  → merge to main — still nothing deploys
  → deployment is a deliberate, separate action from `infrastructure/`
    (`STAGE=dev pnpm infra:diff` / `STAGE=dev pnpm infra:deploy`, or `STAGE=prod`),
    run directly against AWS — not something CI triggers
```

There is no GitHub Actions deploy pipeline. Deployment is done directly —
by a person or by an agent working from `infrastructure/` — using the same
principles either way (no static AWS keys, diff before deploy, explicit
approval before touching prod), per ADR 005 and the `aws-cicd-ts-deploy`
skill.

A long-lived `dev` branch would drift from `main` and require constant
merging for no benefit the environment-gated pipeline doesn't already give —
that's why the rule above forbids it by default.

## Commits

Use Conventional Commits.

Allowed types:

```text
feat
fix
docs
chore
refactor
test
build
ci
perf
revert
```

Examples:

```text
feat: add AWS account connection flow
fix: validate project environment region
docs: define development workflow
```

Rules:

- Write commit messages in English.
- Use the imperative form.
- Keep the subject concise.
- Do not end the subject with a period.
- Each commit should represent one meaningful change.
- Avoid vague messages such as `update`, `changes`, or `fix stuff`.

## Pull Requests

Every pull request should include:

- A clear summary
- The reason for the change
- The main implementation decisions
- Testing performed
- Screenshots for visual changes
- Relevant documentation updates
- Known limitations or follow-up work

Pull requests should:

- Remain small enough to review effectively
- Avoid unrelated changes
- Pass automated checks
- Receive review before merge
- Use squash merge unless another strategy is documented

## Code Style

General rules:

- Use TypeScript by default.
- Enable strict type checking.
- Avoid `any` unless there is a documented reason.
- Prefer explicit domain types.
- Keep functions focused.
- Keep modules small and cohesive.
- Prefer composition over inheritance.
- Avoid hidden side effects.
- Use meaningful names.
- Remove dead code.
- Do not leave commented-out implementation code.

Formatting and linting are enforced automatically.

Do not manually override repository formatting rules.

## Architecture Boundaries

Architecture boundaries, the domain model, and system structure are defined in `docs/architecture.md`. Implementation must follow it, in particular the Clear Boundaries and Shared Contracts principles.

## Testing

Use the smallest effective test level.

### Unit Tests

Use unit tests for:

- Domain rules
- Validation
- Pure transformations
- Pricing and usage calculations
- Authorization decisions
- Generation rules

### Integration Tests

Use integration tests for:

- API handlers
- Persistence
- AWS integrations
- Authentication flows
- Event processing
- Repository integrations

### End-to-End Tests

Use end-to-end tests for critical user flows such as:

- Registration
- Workspace creation
- Project creation
- AWS account connection
- Workload discovery
- Application generation
- Review and approval
- Deployment
- Sign-up gating (invite-only)

### Testing Rules

- New behavior should include appropriate tests.
- Bug fixes should include a regression test when practical.
- Tests must be deterministic.
- Do not depend on production resources.
- Mock only external boundaries, not core domain behavior.
- Use isolated test accounts and environments for AWS integration tests.
- Clean up resources created by tests.

## Code Quality Checks

Before opening or updating a pull request, run:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

Before merging significant changes, also run the relevant `pnpm build`, `pnpm test:integration`, and `pnpm test:e2e`.

GitHub Actions runs these same checks on every pull request.

A change must not be merged with failing required checks.

## Security

- Never commit secrets, tokens, private keys, credentials, or `.env` files with real values.
- Use temporary AWS credentials.
- Apply least-privilege permissions.
- Keep read and deployment permissions separate.
- Validate all external input.
- Avoid logging sensitive data.
- Redact secrets from errors and telemetry.
- Review new dependencies for security and maintenance risk.
- Do not bypass approval controls in production.
- Report suspected secret exposure immediately and rotate affected credentials.

## Dependencies

Before adding a dependency, confirm that:

- The problem cannot be solved reasonably with existing tools.
- The package is actively maintained.
- The license is compatible with the project.
- The package does not introduce excessive size or complexity.
- The package does not duplicate an existing dependency.
- The package is appropriate for its runtime environment.

Prefer well-maintained, narrowly scoped dependencies.

## Documentation

Update documentation when a change affects:

- Product behavior
- MVP scope
- Public APIs
- Architecture
- Development commands
- Environment variables
- Security rules
- Accepted technical decisions
- Brand or design-system rules

Documentation locations:

```text
README.md
docs/product.md
docs/architecture.md
docs/roadmap.md
docs/development.md
docs/design-system.md
docs/decisions/
brand/README.md
CLAUDE.md
```

Do not document the same decision in several places. Update the source of truth and reference it elsewhere.

## Architecture Decisions

Create an architecture decision record when a decision:

- Affects multiple applications or packages
- Is difficult to reverse
- Introduces an important dependency
- Changes a security boundary
- Changes the data model significantly
- Changes deployment or infrastructure strategy
- Establishes a long-term convention

Decision records belong in:

```text
docs/decisions/
```

Accepted decisions must not be changed silently.

## Generated Code

Generated code must:

- Follow repository conventions
- Pass formatting and linting
- Pass type checking
- Include tests where applicable
- Use supported AWS patterns
- Avoid hardcoded secrets
- Be reviewable before deployment
- Remain editable by users
- Avoid undocumented dependencies

Generated output should not be treated as trusted until validation succeeds.

## Infrastructure Development

- Use AWS CDK for Zerverless infrastructure.
- Review `cdk diff` before deployment.
- Deploy development environments before production.
- Require explicit approval for production changes.
- Keep environment configuration separate.
- Avoid manual changes that create undocumented drift.
- Record deployment results and failures.
- Define cleanup behavior for temporary resources.

## Definition of Done

A change is ready to merge when every item below is true.

```text
[ ] Behavior is implemented and matches docs/product.md
[ ] Scope is focused, following repository conventions
[ ] Architecture boundaries are respected
[ ] No unnecessary dependency was added
[ ] Tests cover the important behavior and pass
[ ] Lint and type checking pass
[ ] Security implications were reviewed
[ ] Environment variables are documented
[ ] Documentation was updated
[ ] No secrets or debug artifacts remain
[ ] The pull request explains the change clearly
[ ] Reviewed, approved, and safe to deploy
```
