import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

interface FakeAuthenticatedEventOptions {
  userId: string;
  email: string;
  body?: unknown;
  pathParameters?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
}

export function makeAuthenticatedEvent(
  options: FakeAuthenticatedEventOptions,
): APIGatewayProxyEventV2WithJWTAuthorizer {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: "/test",
    rawQueryString: "",
    headers: {},
    requestContext: {
      accountId: "123456789012",
      apiId: "test-api",
      domainName: "test-api.execute-api.us-east-1.amazonaws.com",
      domainPrefix: "test-api",
      http: {
        method: "POST",
        path: "/test",
        protocol: "HTTP/1.1",
        sourceIp: "127.0.0.1",
        userAgent: "vitest",
      },
      requestId: "req-1",
      routeKey: "$default",
      stage: "$default",
      time: "01/Jan/2026:00:00:00 +0000",
      timeEpoch: 0,
      authorizer: {
        jwt: {
          claims: { sub: options.userId, email: options.email, email_verified: "true" },
          scopes: null,
        },
      },
    },
    isBase64Encoded: false,
    pathParameters: options.pathParameters,
    queryStringParameters: options.queryStringParameters,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}
