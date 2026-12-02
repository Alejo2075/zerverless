# ADR 012: S3 + CloudFront Static Hosting for `apps/site` and `apps/platform`

## Status

Accepted

Amended by ADR 036 — `apps/site` moved to the consultancy's repository; `apps/platform` hosting (`PlatformStack`) is now separate from its content (`PlatformAssetsStack`).

## Context

Neither `apps/site` (the marketing site) nor `apps/platform` (the authenticated web app) has anywhere to live in AWS — no S3, CloudFront, or any other hosting resource exists anywhere in `infrastructure/`, and neither `docs/architecture.md` nor any prior ADR specifies one. Both apps are, as built, fully static: `apps/platform` is a Vite SPA with client-side routing (TanStack Router) and no server dependency; `apps/site` is a Next.js app with no API routes and no `middleware.ts`, so nothing in it actually requires a server today. `next/image` is used in three components, which by default depends on Next's Image Optimization API (a server-side function) — the one piece of `apps/site` that isn't already server-free.

`infrastructure/config/stage.ts`'s `domain` config and the existing `DnsStack` already establish the pattern for real per-stage domains (prod only; dev intentionally has none, per `docs/plans/phase-3-onboard.md`). See Amendment 1 for the later addition of the bare apex domain.

## Decision

Both apps get static hosting: an S3 bucket (private, no public access) behind a CloudFront distribution, deployed via a shared CDK construct.

- **`apps/site` moves to Next's static export** (`output: "export"` in `next.config.ts`, `images: { unoptimized: true }` since the Image Optimization API needs a server that a static export doesn't have). No API routes or middleware exist, so nothing else blocks this.
- **One shared `StaticSite` construct** (`infrastructure/src/constructs/static-site.ts`) — S3 bucket, CloudFront distribution, optional custom domain, `BucketDeployment` for sync + cache invalidation — instantiated once each by two separate stacks, `SiteStack` and `PlatformStack`. Separate stacks because the two apps are independently deployable with separate blast radius, even though their infrastructure shape is identical.
- **Origin Access Control (OAC)**, via `S3BucketOrigin.withOriginAccessControl()` — not the deprecated Origin Access Identity (OAI) / `S3Origin` path.
- **SPA-fallback error responses only for `apps/platform`**: 403 and 404 both rewritten to `/index.html` with a 200 status, so client-side routes (e.g. `/workspaces`) resolve correctly on direct navigation or refresh. `apps/site` does not get this — Next's static export produces a real HTML file per route, so a missing page should genuinely 404.
- **No custom domain in `dev`** — same optional-props pattern (`hostedZone?`, `certificate?`, guarded on `domain && hostedZone && certificate`) already used by `IdentityStack`/`ApiStack`. Dev is exposed on CloudFront's own auto-generated domain, exactly like Cognito's Hosted UI already is in dev.
- **`apps/site`'s primary URL is `www.zerverless.com`.** See Amendment 1 for the later addition of `zerverless.com` to the same distribution. `apps/platform` keeps its existing `app.zerverless.com` (`platformSubdomain`, unchanged).
- **S3 buckets are not versioned.** They hold nothing but regenerated build output, never hand-edited — there's no "previous version" worth recovering; a redeploy is the recovery mechanism.

## Consequences

### Positive

- Cheap: pay-per-request (S3 storage + CloudFront requests), no idle compute, no server to patch or scale.
- Both apps' actual deployed weight is identical regardless of framework — `apps/site`'s Next.js dependency is a build-time concern only once exported statically, not a hosting-cost or runtime concern.
- Reuses the exact optional-domain-props pattern already established by `IdentityStack`/`ApiStack` — no new conditional-wiring convention introduced.
- The site-specific certificate covers both marketing hostnames without changing the shared wildcard certificate used by other product surfaces.

### Negative

- No SSR/ISR capability for `apps/site` going forward — if a future page genuinely needs server-side rendering or on-demand revalidation, this decision has to be revisited (a different hosting mechanism, not just a config flag).
- `next/image`'s automatic optimization is off (`unoptimized: true`) — images are served as-is, no automatic resizing/format conversion.
- No access logging, WAF, or multi-region replication on either bucket/distribution — not needed to make `dev` deployable; add if a real operational need shows up.

## Follow-up

- Revisit static export if `apps/site` ever needs a genuinely dynamic feature (the docs section, when built via Fumadocs, is still static-export-compatible — Fumadocs generates MDX-based static content, it doesn't require SSR on its own).

## Amendment 1: serve the site from the bare apex

The original decision deliberately deferred `zerverless.com` because the shared wildcard certificate did not cover the zone apex. The apex Route 53 alias was later added only to satisfy Cognito custom-domain validation, but CloudFront still rejected requests because neither its alternate domain names nor its certificate included the apex.

`DnsStack` now provisions a separate marketing-site certificate for `zerverless.com` with `www.zerverless.com` as a Subject Alternative Name; the existing wildcard certificate used by Cognito, API Gateway, and `apps/platform` remains unchanged. `SiteStack` adds the apex as a second alternate domain name on the existing marketing-site distribution. Both hostnames therefore serve the same static site, and the contact-form CORS allowlist includes both origins. This avoids a second distribution or redirect service while preserving `www` compatibility and limits the certificate change to the marketing site.
