# Contributing to Zerverless

Thanks for your interest in improving Zerverless.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Read `docs/product.md` (scope) and `docs/architecture.md` (boundaries). Decisions that affect several packages, are hard to reverse, or change a security or data-model boundary need an ADR in `docs/decisions/` — see `docs/development.md` → Architecture Decisions.
- Non-negotiables: AWS only, AWS CDK only, TypeScript only, no permanent credentials for connected accounts, and no automated deployments (ADRs 001–008, 036).

## Development

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm build
```

Run the console locally against a deployed dev stage: copy `apps/platform/.env.example` to `apps/platform/.env.local`, fill it from that stage's SSM parameters, and run `pnpm --filter @zerverless/platform dev`.

## Pull requests

- Branch from `main` (`feature/…`, `fix/…`, `docs/…`, `chore/…`).
- Conventional Commits, English, imperative subject (`feat(discovery): collect SNS subscriptions`).
- Include tests for new behavior and a regression test for bug fixes.
- Update the document that owns the topic you changed (see `CLAUDE.md` → Source of Truth) instead of adding a second copy.
- CI must pass: lint, typecheck, tests, build.

## Licensing of contributions

Zerverless is licensed under Apache-2.0. By submitting a contribution you agree that it is licensed under the same terms (Apache-2.0 §5), and you confirm you have the right to submit it. Sign off your commits (`git commit -s`) to certify the [Developer Certificate of Origin](https://developercertificate.org/).
