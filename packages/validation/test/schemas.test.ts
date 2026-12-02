import { describe, expect, it } from "vitest";

import { emailSchema, passwordSchema, slugSchema } from "../src/index.js";

describe("emailSchema", () => {
  it("accepts a valid email and rejects a malformed one", () => {
    expect(emailSchema.safeParse("user@example.com").success).toBe(true);
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });
});

describe("slugSchema", () => {
  it("accepts lowercase hyphenated segments and rejects invalid characters", () => {
    expect(slugSchema.safeParse("acme-corp").success).toBe(true);
    expect(slugSchema.safeParse("Acme Corp").success).toBe(false);
    expect(slugSchema.safeParse("ab").success).toBe(false);
  });
});

describe("passwordSchema", () => {
  it("requires length and character-class diversity", () => {
    expect(passwordSchema.safeParse("Sh0rt!").success).toBe(false);
    expect(passwordSchema.safeParse("longenoughbutnodigitsorsymbols").success).toBe(false);
    expect(passwordSchema.safeParse("Valid-Password9").success).toBe(true);
  });
});
