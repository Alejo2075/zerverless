# ADR 031: Customer Telemetry Redaction Approach and Raw-Telemetry Retention Window

## Status

Accepted

## Context

`docs/architecture.md`'s Operational Analysis section is explicit and binding: *"Customer CloudWatch logs originate from the customer's own application and may contain secrets or personal data the customer logged themselves. They must be scanned and redacted for likely secrets before storage or AI analysis, the same as any other sensitive data under Security."* and *"Raw telemetry should not be retained longer than necessary."* Neither requirement had a concrete mechanism before Operate existed — `packages/observability/src/redaction.ts` only redacts Zerverless's own Powertools logs and has no relationship to arbitrary customer-authored log content.

## Decision

**Redaction**: `packages/agent/src/redact.ts`'s `redactCustomerText()` — a pattern-based scanner (AWS access key IDs, generic 40-char secret-key-shaped strings, Bearer tokens, PEM private-key blocks, `key: value`-style assignments naming `api_key`/`secret`/`token`/`password`, and connection strings with an embedded credential) that masks matches with `[REDACTED:<pattern-name>]`, preserving surrounding context. Deliberately pattern-based, not an entropy classifier or ML model: cheap, deterministic, auditable, and covers the overwhelmingly common case (a customer's own application logging its own secrets in a conventional way), not an adversarial-obfuscation threat model. `summarize-evidence.ts` calls this on every piece of evidence before it is ever written to S3 or handed to Bedrock — there is no code path in `services/insights` that stores or sends customer log/metric text without going through this function first.

**Retention**: `InsightsEvidenceBucket` (`insights-service-stack.ts`) has a **7-day** S3 lifecycle expiration — deliberately much shorter than `GenerationArtifactsBucket`'s 30/90 days, since this bucket holds diagnostic evidence for investigations/corrections already reflected in DynamoDB (`Finding.evidence[].summary`), not the product's own durable output. Once an investigation or scan completes, the summarized, redacted evidence in `Finding`/`Investigation` records is what persists; the raw payload in S3 is a short-lived audit trail, not a permanent store.

## Consequences

### Positive

- Every customer log/metric value that reaches Bedrock or DynamoDB has already passed through one auditable redaction function — a security review has exactly one place to check.
- The 7-day window is short enough to satisfy "not longer than necessary" while still giving a reasonable window to investigate a bug in the redaction/collection pipeline itself before evidence disappears.

### Negative

- Pattern-based redaction has false negatives (an unconventional secret format, e.g. a customer's own bespoke token scheme, won't match any pattern) and occasional false positives (a 40-character non-secret string gets redacted). This is a known, accepted limitation of the approach — not a claim of perfect coverage.
- 7 days may be too short for a customer wanting to revisit an old investigation's raw evidence; the summarized version in the `Finding`/`Investigation` record itself has no such limit today, which could be revisited if it turns out to retain too much.

## Follow-up

- If a customer reports a secret leaking through despite redaction, add the specific pattern rather than switching approaches wholesale — the pattern list is meant to grow incrementally as real gaps are found.
- Revisit whether `Finding.evidence[].summary` (which persists indefinitely in DynamoDB, unlike the S3 raw payload) needs its own retention policy once real usage data exists.
