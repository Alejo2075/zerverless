export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class NotFoundError extends HttpError {
  constructor(message: string) {
    super(404, "NOT_FOUND", message);
  }
}

export class BadRequestError extends HttpError {
  constructor(code: string, message: string) {
    super(400, code, message);
  }
}

/**
 * For a request that is well-formed but conflicts with current state — a
 * connection still referenced by an environment, a repository already linked.
 * Distinct from DomainError, which maps to 409 through the same path but is
 * raised by domain invariants rather than by a handler's own precondition.
 */
export class ConflictError extends HttpError {
  constructor(code: string, message: string) {
    super(409, code, message);
  }
}

/**
 * For a request that is well-formed and the caller is authenticated, but the
 * specific resource just isn't theirs — e.g. accepting an invitation sent to
 * a different email address. Distinct from `@zerverless/auth`'s
 * `AuthorizationError` (also mapped to 403 by `withErrorHandling`), which is
 * specifically for workspace-role checks; this is for everything else.
 */
export class ForbiddenError extends HttpError {
  constructor(code: string, message: string) {
    super(403, code, message);
  }
}
