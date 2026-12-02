import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { describe, expect, it } from "vitest";

import { getAuthContext } from "../src/auth-context.js";
import { ForbiddenError } from "../src/errors.js";

function eventWithClaims(
  claims: Record<string, string | boolean>,
): APIGatewayProxyEventV2WithJWTAuthorizer {
  return {
    requestContext: { authorizer: { jwt: { claims, scopes: null } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

describe("getAuthContext", () => {
  it("returns the caller for a verified email", () => {
    expect(
      getAuthContext(
        eventWithClaims({ sub: "u1", email: "a@example.com", email_verified: "true" }),
      ),
    ).toEqual({
      userId: "u1",
      email: "a@example.com",
    });
  });

  it("rejects an unverified email — it could be someone else's address", () => {
    expect(() =>
      getAuthContext(
        eventWithClaims({ sub: "u1", email: "victim@example.com", email_verified: "false" }),
      ),
    ).toThrow(ForbiddenError);
    expect(() =>
      getAuthContext(eventWithClaims({ sub: "u1", email: "victim@example.com" })),
    ).toThrow(ForbiddenError);
  });
});
