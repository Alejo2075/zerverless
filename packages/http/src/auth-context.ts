import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

export interface AuthContext {
  userId: string;
  email: string;
}

/** Reads the caller's identity from the Cognito JWT authorizer's claims (api-stack.ts). */
export function getAuthContext(event: APIGatewayProxyEventV2WithJWTAuthorizer): AuthContext {
  const claims = event.requestContext.authorizer.jwt.claims;
  const userId = claims.sub;
  const email = claims.email;
  if (typeof userId !== "string" || typeof email !== "string") {
    throw new Error(
      "JWT claims are missing sub/email — check the User Pool client's requested scopes.",
    );
  }
  return { userId, email };
}
