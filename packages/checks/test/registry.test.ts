import { describe, expect, it } from "vitest";

import { ALL_CHECKS } from "../src/registry.js";

describe("ALL_CHECKS", () => {
  it("registers one check per initial Phase 9 category with unique ids", () => {
    const ids = ALL_CHECKS.map((check) => check.definition.id);
    expect(new Set(ids).size).toBe(ids.length);

    const categories = new Set(ALL_CHECKS.map((check) => check.definition.category));
    expect(categories).toEqual(new Set(["cost", "performance", "reliability", "observability", "security"]));
  });
});
