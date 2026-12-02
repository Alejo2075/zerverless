import { describe, expect, it } from "vitest";

import { parseRuntimeConfig } from "./env";

const valid = {
  apiBaseUrl: "https://api.example.com",
  userPoolId: "us-east-1_pool",
  userPoolClientId: "client",
  cognitoHostedUiDomain: "https://auth.example.com",
  awsRegion: "us-east-1",
};

describe("parseRuntimeConfig", () => {
  it("accepts a complete config", () => {
    expect(parseRuntimeConfig(valid)).toEqual(valid);
  });

  it("drops unknown keys", () => {
    expect(parseRuntimeConfig({ ...valid, extra: "x" })).toEqual(valid);
  });

  it("names every missing key", () => {
    expect(() => parseRuntimeConfig({ apiBaseUrl: "https://api.example.com" })).toThrow(
      /userPoolId, userPoolClientId, cognitoHostedUiDomain, awsRegion/,
    );
  });
});
