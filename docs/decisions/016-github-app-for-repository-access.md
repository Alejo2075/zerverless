# ADR 016: Use a GitHub App, Not an OAuth App, for Repository Connections

## Status

Accepted

Accepted, still deferred. Under ADR 036 each self-hosted installation would register its own GitHub App.

## Context

Two source-of-truth documents disagree about how repository access works:

- `docs/roadmap.md`, Phase 4: "GitHub repository connection (its own OAuth App and permission scope, unrelated to user authentication — ADR 011 removed GitHub as a sign-in method)."
- `docs/architecture.md` → GitHub Integration: "GitHub integration should use a GitHub App for repository access."

The disagreement has to be resolved before any code is written, because the two mechanisms differ in credential lifetime, permission granularity, who consents, and whether webhooks come for free — none of which is a detail that can be swapped later without rewriting the integration and re-onboarding every connected customer.

Both are unrelated to user sign-in: ADR 011 removed GitHub as an authentication method entirely, so this is purely about repository access.

What the product needs (`docs/product.md` → Connect, `docs/architecture.md` → GitHub Integration): read repository metadata, source, branches, and commits; create repositories, branches, and commits; open pull requests; and process webhooks with verified signatures and idempotent delivery handling.

## Decision

**Use a GitHub App.** `docs/roadmap.md`'s "OAuth App" wording is corrected to match.

Rationale, in the order that decided it:

1. **Credential lifetime.** A GitHub App mints installation access tokens that expire in one hour and are requested on demand from a signed JWT. An OAuth App holds a user access token that is long-lived and, in practice, stored. ADR 004 committed the product to temporary credentials for AWS; holding a long-lived broad git credential instead would be the same risk wearing a different logo.

2. **Permission granularity and who consents.** A GitHub App is installed on selected repositories by someone with authority over them, and its permissions are declared and fixed. An OAuth App acts as the authorizing *user*, with the union of that user's repository access — so a connection made by an org admin quietly carries access to every repository they can reach, including ones unrelated to the project.

3. **Webhooks are built in.** The App declares its webhook endpoint and secret once at registration. With an OAuth App, per-repository webhooks have to be created and reconciled by Zerverless as a separate moving part.

4. **Attribution and survivability.** App-authored commits and pull requests appear as the App, not as whichever employee happened to click connect — and the connection does not break when that person leaves the organization.

Implementation consequences that follow directly:

- The App's private key and webhook secret live in Secrets Manager, created as empty placeholders by CDK and populated out of band — the same pattern Phase 3 established, so no secret material is ever in the repository or in a CloudFormation template.
- Installation access tokens are **minted per operation and never stored** — not in DynamoDB, not cached across invocations beyond the life of one request.
- The stored entity is the installation (`installationId`, the account it is installed on, its status), not a token.
- Webhook deliveries are verified with HMAC-SHA256 over the raw body using a timing-safe comparison, and made idempotent by `X-GitHub-Delivery`.
- Repositories are keyed by GitHub's numeric repository id, not `full_name`, which changes on rename or transfer.

## Consequences

### Positive

- No long-lived git credential is ever held by Zerverless.
- Repository scope is chosen explicitly by the installer, and visible to them in GitHub's own UI.
- Webhook signature verification and delivery identifiers come with the mechanism rather than being bolted on.
- Access survives personnel changes; revocation is a single uninstall the customer controls.

### Negative

- Higher setup cost than an OAuth App: registering the App, managing a private key, and implementing JWT-then-installation-token minting rather than storing one token.
- The installation flow is a redirect to GitHub and back, with `state` that must be signed and validated — more moving parts than an OAuth code exchange.
- Installation tokens are per-installation, so a customer with repositories across several organizations installs the App several times, and Zerverless must model multiple installations per workspace.
- GitHub Apps cannot act as a user for the few operations that genuinely require user identity (none needed today); if one appears, it requires adding user-to-server tokens on top, not switching mechanisms.

## Follow-up

- Register the App per stage (a `dev` App and a `prod` App) so `dev` webhooks never reach `prod`, and record the registration steps in the phase plan, whenever this work is rescheduled.
- `push`-driven repository synchronization stays out of scope regardless of when GitHub connection is built; the webhook handler design here processes `installation` and `repository` events only, enough to keep connection state honest.

## Amendment (Phase 4 rescope — GitHub deferred)

The GitHub App integration described above was fully implemented in the same session this ADR was accepted in — installation flow, token minting, webhook handling, and the `apps/platform` connect/repo-picker UI all built and passing tests. Before deployment, Phase 4 was rescoped to AWS account connections only: `docs/roadmap.md`'s Phase 4 Build and Done lists no longer include GitHub repository connection.

As a direct consequence, all of that implementation was **removed from the codebase and undeployed from `dev`** — `services/connections`'s GitHub handlers and repositories, the domain entities, the contracts, the SDK client methods, the CDK Lambdas/routes/secrets in `ConnectionsServiceStack`, and the platform UI. This is a scope and timing decision, not a reversal of this ADR's answer: **the App-vs-OAuth decision above stands unchanged.** Whenever GitHub repository connection is scheduled again, it should be rebuilt as a GitHub App per this ADR's reasoning, not reopened as a design question.
