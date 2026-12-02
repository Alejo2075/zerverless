import { describe, expect, it } from "vitest";

import { deriveAppName } from "../src/app.js";

describe("deriveAppName", () => {
  it("reads the Project tag when present", () => {
    expect(deriveAppName({ Project: "zerverless", Stage: "dev" })).toBe("zerverless");
  });

  it("falls back to a case/spelling variant when Project is absent", () => {
    expect(deriveAppName({ application: "nautacloud" })).toBe("nautacloud");
  });

  it("prefers the first matching key in priority order", () => {
    expect(deriveAppName({ Project: "a", Application: "b" })).toBe("a");
  });

  it("returns undefined when no known app tag key is present", () => {
    expect(deriveAppName({ Owner: "someone", Stage: "dev" })).toBeUndefined();
  });

  it("returns undefined for an empty tag map", () => {
    expect(deriveAppName({})).toBeUndefined();
  });
});
