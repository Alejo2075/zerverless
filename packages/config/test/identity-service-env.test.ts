import { describe, expect, it } from "vitest";

import { loadIdentityServiceEnv, loadPostConfirmationEnv } from "../src/identity-service-env.js";

describe("loadIdentityServiceEnv", () => {
  const validEnv = {
    TABLE_NAME: "table",
    GSI1_NAME: "GSI1",
    EVENT_BUS_NAME: "bus",
    USER_POOL_ID: "pool",
    USER_POOL_CLIENT_ID: "client",
    EMAIL_FROM_ADDRESS: "no-reply@example.com",
    PLATFORM_URL: "https://app.example.com",
  };

  it("returns parsed values when all fields are present", () => {
    expect(loadIdentityServiceEnv(validEnv)).toEqual(validEnv);
  });

  it("throws when EVENT_BUS_NAME is missing", () => {
    expect(() =>
      loadIdentityServiceEnv({
        TABLE_NAME: "table",
        GSI1_NAME: "GSI1",
        USER_POOL_ID: "pool",
        USER_POOL_CLIENT_ID: "client",
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});

describe("loadPostConfirmationEnv", () => {
  it("only requires TABLE_NAME and GSI1_NAME — not the User Pool or event bus", () => {
    expect(loadPostConfirmationEnv({ TABLE_NAME: "table", GSI1_NAME: "GSI1" })).toEqual({
      TABLE_NAME: "table",
      GSI1_NAME: "GSI1",
    });
  });

  it("throws when TABLE_NAME is missing", () => {
    expect(() => loadPostConfirmationEnv({ GSI1_NAME: "GSI1" })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
