import { describe, expect, it } from "vitest";

import { loadPreSignUpEnv } from "../src/index.js";

describe("loadPreSignUpEnv", () => {
  it("defaults to invite-only with empty lists", () => {
    const env = loadPreSignUpEnv({ TABLE_NAME: "t", GSI1_NAME: "GSI1" });
    expect(env.policy).toEqual({ mode: "invite-only", adminEmails: [], allowedEmailDomains: [] });
  });

  it("parses comma lists, lowercases them, and strips a leading @ from domains", () => {
    const env = loadPreSignUpEnv({
      TABLE_NAME: "t",
      GSI1_NAME: "GSI1",
      SIGN_UP_MODE: "open",
      ADMIN_EMAILS: " Admin@Example.com , ops@example.com",
      ALLOWED_EMAIL_DOMAINS: "@Example.com,corp.io",
    });
    expect(env.policy).toEqual({
      mode: "open",
      adminEmails: ["admin@example.com", "ops@example.com"],
      allowedEmailDomains: ["example.com", "corp.io"],
    });
  });
});
