import { randomUUID } from "node:crypto";

import type { APIGatewayProxyEventV2 } from "aws-lambda";

const CORRELATION_HEADER = "x-correlation-id";

/**
 * Every request carries a correlation identifier (docs/architecture.md,
 * Observability). Reuses an inbound header if present (propagated from
 * `apps/platform`), falls back to API Gateway's own request id,
 * and only generates a fresh one if neither is available.
 */
export function getCorrelationId(event: APIGatewayProxyEventV2): string {
  const header = event.headers?.[CORRELATION_HEADER];
  if (header) return header;
  return event.requestContext.requestId ?? randomUUID();
}
