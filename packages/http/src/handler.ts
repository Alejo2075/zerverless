import { AuthorizationError } from "@zerverless/auth";
import { DomainError } from "@zerverless/domain";
import { getCorrelationId, redactMessage } from "@zerverless/observability";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { ZodError } from "zod";

import { HttpError } from "./errors.js";
import { errorResponse } from "./response.js";

interface Logger {
  error(message: string): void;
}

type ApiHandler<Event extends APIGatewayProxyEventV2> = (
  event: Event,
) => Promise<APIGatewayProxyStructuredResultV2>;

/**
 * Central error → HTTP status mapping so individual handlers only ever throw,
 * never format a response for the failure paths. Shared by every backend
 * service; `serviceName` only appears in the internal log line, never in the
 * response body, which must not expose internal detail
 * (docs/architecture.md — Failure Handling).
 */
export function withErrorHandling<Event extends APIGatewayProxyEventV2>(
  serviceName: string,
  logger: Logger,
  handler: ApiHandler<Event>,
): ApiHandler<Event> {
  return async (event) => {
    const correlationId = getCorrelationId(event);
    try {
      return await handler(event);
    } catch (error) {
      if (error instanceof ZodError) {
        return errorResponse(400, "INVALID_REQUEST", error.issues.map((i) => i.message).join("; "));
      }
      if (error instanceof HttpError) {
        return errorResponse(error.statusCode, error.code, error.message);
      }
      if (error instanceof AuthorizationError) {
        return errorResponse(403, error.code, error.message);
      }
      if (error instanceof DomainError) {
        return errorResponse(409, error.code, error.message);
      }
      // Redacted: an unexpected AWS SDK error can carry credential material or
      // the connection's external ID in its message (ADR 004).
      logger.error(
        `Unhandled error in ${serviceName} handler [correlationId=${correlationId}]: ${redactMessage(error)}`,
      );
      return errorResponse(500, "INTERNAL_ERROR", "Something went wrong.");
    }
  };
}
