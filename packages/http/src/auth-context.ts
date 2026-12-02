import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { ForbiddenError } from "./errors.js";

export interface AuthContext {
  userId: string;
  email: string;
}

/**
 * Reads the caller's identity from the Cognito JWT authorizer's claims
 * (api-stack.ts). The email is only trusted once Cognito has verified it:
 * a user can change their own (mutable) email attribute, and an unverified
 * address must never be enough to claim an invitation sent to it.
 */
export function getAuthContext(event: APIGatewayProxyEventV2WithJWTAuthorizer): AuthContext {
  const claims = event.requestContext.authorizer.jwt.claims;
  const userId = claims.sub;
  const email = claims.email;
  if (typeof userId !== "string" || typeof email !== "string") {
    throw new Error(
      "JWT claims are missing sub/email — check the User Pool client's requested scopes.",
    );
  }
  const emailVerified = claims.email_verified;
  if (emailVerified !== true && emailVerified !== "true") {
    throw new ForbiddenError(
      "EMAIL_NOT_VERIFIED",
      "Verify your email address before using Zerverless.",
    );
  }
  return { userId, email };
}
