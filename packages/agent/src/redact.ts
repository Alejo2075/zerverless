/**
 * Redacts likely secrets from arbitrary CUSTOMER log/telemetry text before
 * it's stored or sent to Bedrock — the binding requirement from
 * docs/architecture.md's Operational Analysis section: "Customer CloudWatch
 * logs... must be scanned and redacted for likely secrets before storage or
 * AI analysis." Distinct from `packages/observability/src/redaction.ts`,
 * which only redacts ZERVERLESS's own Powertools logs and has no
 * relationship to arbitrary customer-authored log content (ADR 031).
 */

interface SecretPattern {
  name: string;
  pattern: RegExp;
}

// Deliberately pattern-based, not a full entropy/ML classifier — cheap,
// deterministic, and covers the overwhelmingly common cases a customer's
// own application logs are likely to leak (they logged their own secrets,
// not adversarially obfuscated ones).
const SECRET_PATTERNS: SecretPattern[] = [
  { name: "aws-access-key-id", pattern: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { name: "aws-secret-access-key", pattern: /\b[A-Za-z0-9/+=]{40}\b/g },
  { name: "bearer-token", pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]{16,}=*\b/g },
  { name: "private-key-block", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: "generic-api-key-assignment", pattern: /\b(api[_-]?key|secret|token|password)\s*[:=]\s*["']?[A-Za-z0-9\-._~+/]{12,}["']?/gi },
  { name: "connection-string-credential", pattern: /\b\w+:\/\/[^\s:/@]+:[^\s:/@]+@[^\s/]+/g },
];

export interface RedactionResult {
  text: string;
  redactionCount: number;
}

/** Masks every match with `[REDACTED:<pattern-name>]`, preserving surrounding context for the AI/human reader. */
export function redactCustomerText(text: string): RedactionResult {
  let redacted = text;
  let redactionCount = 0;

  for (const { name, pattern } of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, () => {
      redactionCount += 1;
      return `[REDACTED:${name}]`;
    });
  }

  return { text: redacted, redactionCount };
}
