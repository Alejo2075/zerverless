import { describe, expect, it } from "vitest";

import { slugify } from "../src/workspace.js";

describe("slugify", () => {
  it("lowercases, replaces non-alphanumerics with hyphens, and trims edges", () => {
    expect(slugify("Acme  Corp!")).toBe("acme-corp");
    expect(slugify("--Leading and trailing--")).toBe("leading-and-trailing");
  });

  it("caps length at 40 characters", () => {
    const long = "a".repeat(100);
    expect(slugify(long)).toHaveLength(40);
  });
});
