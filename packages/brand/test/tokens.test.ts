import { describe, expect, it } from "vitest";

import { tokens } from "../src/tokens.generated.js";

describe("tokens", () => {
  it("parses the brand colors from /brand/colors/tokens.css", () => {
    expect(tokens.brandRed).toBe("#f62500");
    expect(tokens.primary).toBe("#f62500");
    expect(tokens.primaryHover).toBe("#dc2100");
  });

  it("camelCases every custom property name", () => {
    expect(Object.keys(tokens)).toContain("primaryForeground");
    expect(Object.keys(tokens)).not.toContain("primary-foreground");
  });
});
