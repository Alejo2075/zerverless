import type { FindingCategory } from "./finding.js";

/**
 * The self-registration shape every `packages/checks` module exports
 * alongside its `detect()` function. Versioned so a `Finding.checkVersion`
 * freezes provenance and old findings stay explainable after a check's
 * detection logic evolves (docs/architecture.md's Optimization Engine
 * section; ADR 033).
 */
export interface CheckDefinition {
  id: string;
  version: string;
  category: FindingCategory;
  title: string;
  description: string;
  supportedResourceTypes: string[];
  /** e.g. ["cloudwatch-metrics:lambda", "resource-config:lambda"] — what CollectTelemetry-style data this check needs. */
  requiredData: string[];
  /** Whether this check can produce an AI-generated correction via generate-correction.ts, or is detect-only. */
  supportsCorrection: boolean;
}
