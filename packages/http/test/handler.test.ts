import { AuthorizationError } from "@zerverless/auth";
import { DomainError } from "@zerverless/domain";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { BadRequestError, ConflictError, NotFoundError } from "../src/errors.js";
import { withErrorHandling } from "../src/handler.js";

const event = {
  headers: {},
  requestContext: { requestId: "req-1" },
} as unknown as APIGatewayProxyEventV2;

const wrap = (throws: unknown) => {
  const logger = { error: vi.fn() };
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- exercising non-Error rejections (ZodError, DomainError) on purpose
  const handler = withErrorHandling("services/test", logger, () => Promise.reject(throws));
  return { handler, logger };
};

const parseBody = (body: string | undefined) =>
  JSON.parse(body ?? "{}") as { error: { code: string; message: string } };

describe("withErrorHandling", () => {
  it("passes a successful response through untouched", async () => {
    const handler = withErrorHandling("services/test", { error: vi.fn() }, () =>
      Promise.resolve({ statusCode: 201, body: "{}" }),
    );
    expect((await handler(event)).statusCode).toBe(201);
  });

  it("maps a Zod failure to 400 with the field messages", async () => {
    const zodError = z.object({ name: z.string() }).safeParse({}).error;
    const { handler } = wrap(zodError);

    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    expect(parseBody(response.body).error.code).toBe("INVALID_REQUEST");
  });

  it("maps HttpError subclasses to their own status", async () => {
    for (const [error, status] of [
      [new NotFoundError("gone"), 404],
      [new BadRequestError("BAD", "bad"), 400],
      [new ConflictError("IN_USE", "still referenced"), 409],
    ] as const) {
      const { handler } = wrap(error);
      expect((await handler(event)).statusCode).toBe(status);
    }
  });

  it("maps an authorization failure to 403 and a domain invariant to 409", async () => {
    const forbidden = wrap(new AuthorizationError("nope", "INSUFFICIENT_ROLE"));
    expect((await forbidden.handler(event)).statusCode).toBe(403);

    const conflict = wrap(new DomainError("cannot", "INVALID_TRANSITION"));
    expect((await conflict.handler(event)).statusCode).toBe(409);
  });

  it("hides unexpected errors behind a generic 500, exposing no internal detail", async () => {
    const { handler } = wrap(new Error("connection string postgres://user:pw@host"));

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    expect(parseBody(response.body).error.message).toBe("Something went wrong.");
    expect(response.body).not.toContain("postgres");
  });

  it("redacts credential material before it reaches the log line (ADR 004)", async () => {
    const { handler, logger } = wrap(new Error("failed with ASIAIOSFODNN7EXAMPLE"));

    await handler(event);
    const logged = logger.error.mock.calls[0]?.[0] as string;
    expect(logged).not.toContain("ASIAIOSFODNN7EXAMPLE");
    expect(logged).toContain("services/test");
    expect(logged).toContain("req-1");
  });
});
