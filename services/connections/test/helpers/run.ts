import { withErrorHandling } from "@zerverless/http";
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";

type Handler = (
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
) => Promise<APIGatewayProxyStructuredResultV2>;

/**
 * Runs a handler through the same error middleware the deployed Lambda uses,
 * so tests assert the status code and error code a client actually receives
 * rather than the exception type an internal layer happens to throw.
 */
export function run(
  handler: Handler,
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyStructuredResultV2> {
  return withErrorHandling("services/connections", { error: () => undefined }, handler)(event);
}
