import { describe, expect, it } from "vitest";

import { generateCodeChallenge, generateCodeVerifier, generateRandomString } from "./pkce";

describe("generateRandomString / generateCodeVerifier", () => {
  it("produces a 43-character base64url string (unreserved character set only)", () => {
    const value = generateRandomString();

    expect(value).toHaveLength(43);
    expect(value).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it("produces a different value on every call", () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier());
  });
});

describe("generateCodeChallenge", () => {
  // RFC 7636 Appendix B.1 known vector.
  it("matches the RFC 7636 Appendix B.1 known vector", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

    const challenge = await generateCodeChallenge(verifier);

    expect(challenge).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});
