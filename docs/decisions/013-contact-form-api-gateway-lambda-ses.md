# ADR 013: Public Contact Form via a Dedicated API Gateway, Lambda, and SES

## Status

Superseded by ADR 036 — the contact form moved to the consultancy's website repository with `apps/site`.

## Context

`apps/site`'s contact form (`ContactForm`) never submitted anything over the network — `handleSubmit` built a `mailto:` link and set `window.location.href`, opening the visitor's local mail client. That silently does nothing for a visitor with no mail client configured, and produces no loading or error feedback.

Making it genuinely functional requires a real backend, and none of `apps/site`'s existing constraints make an obvious one available:

- `apps/site` is a Next.js **static export** (`output: "export"`, ADR 012) — it cannot have its own Next.js API routes or middleware.
- `infrastructure/src/stacks/api-stack.ts`'s shared `HttpApi` is CORS-scoped to `config.authCallbackUrls` (`apps/platform`'s origins only) and every route on it today sits behind `HttpJwtAuthorizer` (Cognito JWT). It has never had a public route.
- No SES usage, no lead-capture/contact backend, and no `services/*` domain maps to "marketing site contact form" — it isn't product data, and none of the seven ADR-008 backend services (`identity`, `connections`, `discovery`, `generation`, `insights`, `deployment`, `billing`) own it.

## Decision

`apps/site`'s contact form submits to a new, dedicated public HTTP API + Lambda (`ContactFormStack`, `infrastructure/src/stacks/contact-form-stack.ts`), separate from the shared, Cognito-authorized `ApiStack`, and relays the submission by email via Amazon SES (`SendEmailCommand`) — no database, no third-party form service (Formspree, etc. — stays 100% AWS, ADR 001). Spam mitigation for v1 is a honeypot field plus API Gateway throttling only; no CAPTCHA.

- **A new, separate `HttpApi`, not a route on `ApiStack`.** Adding a public route to the shared API would mean loosening its CORS for apps/site's origin and mixing an unauthenticated write route onto an API whose entire design assumes JWT-gated routes — a bigger blast radius than the feature needs, for every current and future ADR-008 service attached to it.
- **No persistence.** Email-only, deliberately avoiding an ADR-007/008 entity-ownership question for something that isn't product data. If a CRM-style history is ever needed, that's a separate decision.
- **The Lambda's source lives at `apps/site/functions/contact-form/`** — a new nested workspace package (added to `pnpm-workspace.yaml`, the same shape as the existing `services/deployment/runner` entry), not under `infrastructure/` (CDK declarations only — even the CodeBuild runner's own executable scripts live outside it) and not under `services/*` (not one of the seven ADR-008 services).
- **SES identity differs by stage**: prod uses `Identity.domain(domain.zoneName)` plus explicit DKIM `CnameRecord`s built from `emailIdentity.dkimRecords` against the existing `DnsStack` hosted zone — fully automated, no manual DNS step. Dev has no hosted zone, so it verifies a single sender address (`Identity.email`) instead, reusing the same address as both sender and recipient to avoid a second manual verification step.
- **Manual, unavoidable step in both stages**: SES starts every account in sandbox mode, requiring both the sender and recipient addresses to be verified identities — nothing in CDK or the AWS API can click the verification email SES sends to each address. Documented as a comment directly above the `EmailIdentity` resource in `contact-form-stack.ts`.
- **Honeypot validation never surfaces as a schema rejection.** The `companyWebsite` field has no length constraint in `@zerverless/validation`'s `contactHoneypotSchema` — rejecting a filled value at the Zod-parse layer would return a distinguishable 400 error, telling a bot it was caught. Whether it's filled is checked as silent business logic in `sendContactEmail`, which still returns a normal success response either way.

## Consequences

### Positive

- Zero new attack surface on the product's authenticated API — the contact form's public route is fully isolated in its own stack, own `HttpApi`, own IAM grants (`grantSendEmail` scoped to the one `EmailIdentity`, no wildcard SES resource).
- No new AWS service category beyond SES, and SES setup for prod is fully CDK-automated (DKIM records included) — no manual DNS work.
- Establishes a reusable pattern (`apps/<app>/functions/<name>/`) for any future app-supporting Lambda that isn't an ADR-008 service, instead of each one inventing its own location.

### Negative

- Two manual, human, one-time steps (verify the sender address, verify the recipient address) block the feature from working after every first deploy in a stage — cannot be scripted away; SES sends the verification email, a person must click it.
- No CAPTCHA and only basic throttling (5 req/s, burst 10) means a moderately sophisticated bot can still get requests through; the honeypot only catches unsophisticated ones. Acceptable for v1 given the low value of a contact-form endpoint as an attack target, but not a strong guarantee.
- No submission history — if support/sales ever wants to search past submissions, that's unbuilt; the only record is whatever lands in the team's inbox.

## Follow-up

- If spam becomes a real problem, add an AWS WAF rate-based rule on the `HttpApi` (v2 HTTP APIs support WAF association) before reaching for a third-party CAPTCHA.
- If a submission history is ever wanted, revisit the no-persistence decision — likely as its own ADR, since it reopens the ADR-007/008 entity-ownership question deliberately avoided here.
