/**
 * Which resource tag identifies the application/product a resource belongs
 * to (ADR 020). Checked in order — a short, case-varied list of common
 * conventions rather than one fixed key, since an arbitrary customer account
 * may spell it differently. This repo's own CDK apps use `Project`
 * (`Tags.of(app).add("Project", ...)` in infrastructure/bin/app.ts).
 * Per-workspace configurability is a documented follow-up, not built here.
 */
const APP_TAG_KEYS = ["Project", "project", "Application", "application", "App", "app"];

export function deriveAppName(tags: Record<string, string>): string | undefined {
  for (const key of APP_TAG_KEYS) {
    if (tags[key]) return tags[key];
  }
  return undefined;
}
