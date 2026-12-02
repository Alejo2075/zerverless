import type { ApplicationSpecResource } from "@zerverless/domain";

import { toKebabCase } from "../naming.js";

/** Renders a minimal smoke test for a generated Lambda handler. */
export function renderLambdaTest(resource: ApplicationSpecResource): string {
  return `import { describe, expect, it } from "vitest";

import { handler } from "../src/handlers/${toKebabCase(resource.logicalName)}.js";

describe("${resource.logicalName}", () => {
  it("responds with a 200", async () => {
    const result = await handler();
    expect(result.statusCode).toBe(200);
  });
});
`;
}
