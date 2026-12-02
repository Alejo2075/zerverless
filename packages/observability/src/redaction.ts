/**
 * "Temporary credentials must never be written to logs" (ADR 004) and
 * "sensitive data must be redacted before logging" (docs/architecture.md —
 * Observability). Both are enforced here rather than left to each caller
 * remembering: any object heading for a log line goes through `redact` first.
 */

const REDACTED = "[redacted]";

/** Matched case-insensitively against object keys. */
const SENSITIVE_KEY_PATTERNS: readonly RegExp[] = [
  /secretaccesskey/i,
  /sessiontoken/i,
  /accesskeyid/i,
  /^credentials$/i,
  /externalid/i,
  /privatekey/i,
  /webhooksecret/i,
  /^password$/i,
  /^token$/i,
  /authorization/i,
];

/** Matched against string values, for secrets that arrive without a telling key. */
const SENSITIVE_VALUE_PATTERNS: readonly RegExp[] = [
  /\bASIA[0-9A-Z]{16}\b/, // temporary access key id
  /\bAKIA[0-9A-Z]{16}\b/, // long-lived access key id
  /\bgh[pousr]_[A-Za-z0-9]{16,}\b/, // GitHub tokens, including installation tokens
  /-----BEGIN[A-Z ]*PRIVATE KEY-----/,
];

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

function redactString(value: string): string {
  return SENSITIVE_VALUE_PATTERNS.reduce(
    (current, pattern) => current.replace(new RegExp(pattern, "g"), REDACTED),
    value,
  );
}

/**
 * Returns a deep copy with sensitive values replaced. Never mutates the input —
 * redacting in place would corrupt the credential object the caller is still using.
 */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;

  // Cycles are possible in SDK error objects, which reference their own request context.
  if (seen.has(value)) return "[circular]";
  seen.add(value);

  if (Array.isArray(value)) return value.map((entry) => redact(entry, seen));

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key,
      isSensitiveKey(key) ? REDACTED : redact(entry, seen),
    ]),
  );
}

/** Convenience for log messages built from an error of unknown shape. */
export function redactMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactString(message);
}
