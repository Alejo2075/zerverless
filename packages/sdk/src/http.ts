import type { z } from "zod";

import { apiErrorFromResponse } from "./errors.js";

export interface SdkClientOptions {
  baseUrl: string;
  /**
   * Returns the current Cognito access token, or `null` when signed out.
   * How that token is obtained/stored (Cognito Hosted UI code exchange,
   * in-memory, etc. — ADR 011) is Track A's own concern; every client here
   * only ever asks for the current value.
   */
  getAccessToken?: () => Promise<string | null>;
}

/**
 * Shared by every typed client this package exports (identity, connections):
 * one request path, one error-parsing rule, one place response validation
 * happens. A change to how auth headers or errors are handled needs to
 * happen once, not once per service's client.
 */
export async function request<T>(
  options: SdkClientOptions,
  schema: z.ZodType<T>,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const token = await options.getAccessToken?.();
  if (token) headers.authorization = `Bearer ${token}`;

  const response = await fetch(`${options.baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) throw await apiErrorFromResponse(response);

  const json: unknown = await response.json();
  return schema.parse(json);
}
