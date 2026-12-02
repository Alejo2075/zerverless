#!/usr/bin/env tsx
// Parses /brand/colors/tokens.css — the single source of truth per
// docs/design-system.md — and generates src/tokens.generated.ts so JS-only
// consumers (e.g. a Cloudscape theme in apps/platform) get the same values
// without anyone hand-copying them and letting them drift.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const packageDir = fileURLToPath(new URL("..", import.meta.url));
const sourcePath = fileURLToPath(new URL("../../../brand/colors/tokens.css", import.meta.url));
const outputPath = `${packageDir}src/tokens.generated.ts`;

const css = readFileSync(sourcePath, "utf-8");
const pattern = /--([a-z0-9-]+):\s*([^;]+);/gi;
const entries: [string, string][] = [];

for (const match of css.matchAll(pattern)) {
  const [, name, value] = match;
  if (!name || !value) continue;
  const camelCase = name.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
  entries.push([camelCase, value.trim()]);
}

if (entries.length === 0) {
  throw new Error(`No CSS custom properties found in ${sourcePath}`);
}

const body = entries.map(([key, value]) => `  ${key}: "${value}",`).join("\n");

const output = `// GENERATED FILE — do not edit by hand.
// Regenerated from /brand/colors/tokens.css by scripts/generate-tokens.ts
// every time this package builds. Edit the source file, not this one.

export const tokens = {
${body}
} as const;

export type TokenName = keyof typeof tokens;
`;

writeFileSync(outputPath, output);
console.log(`Generated ${entries.length} tokens -> ${outputPath}`);
