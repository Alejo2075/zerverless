import { redactCustomerText } from "./redact.js";

import type { FindingEvidenceItem, FindingEvidenceKind } from "@zerverless/domain";

/**
 * Collapses raw collected telemetry into the compact evidence shape
 * `converseWithTool` needs, keeping payloads under both Bedrock's context
 * window and Step Functions' 256KB state-transition limit — the same
 * problem `services/discovery`'s `normalize.ts`/`compare-state.ts` already
 * had to solve by keeping bulk content in S3 and only summaries in state.
 */
export interface RawEvidenceItem {
  kind: FindingEvidenceKind;
  rawText: string;
  /** S3 key this raw payload was (or will be) written to — carried through so the summary can reference it. */
  s3Ref?: string;
}

const MAX_SUMMARY_CHARS = 2000;

export function summarizeEvidence(items: RawEvidenceItem[]): FindingEvidenceItem[] {
  return items.map((item) => {
    const { text: redactedText } = redactCustomerText(item.rawText);
    const summary =
      redactedText.length > MAX_SUMMARY_CHARS
        ? `${redactedText.slice(0, MAX_SUMMARY_CHARS)}… (truncated, ${redactedText.length} chars total)`
        : redactedText;

    return { kind: item.kind, summary, s3Ref: item.s3Ref };
  });
}
