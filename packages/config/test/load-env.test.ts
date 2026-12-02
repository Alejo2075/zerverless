import { describe, expect, it } from "vitest";
import { z } from "zod";

import { loadEnv } from "../src/load-env.js";

describe("loadEnv", () => {
  const schema = z.object({ FOO: z.string().min(1) });

  it("returns parsed values when the environment satisfies the schema", () => {
    expect(loadEnv(schema, { FOO: "bar" })).toEqual({ FOO: "bar" });
  });

  it("throws a descriptive error when required variables are missing", () => {
    expect(() => loadEnv(schema, {})).toThrow(/Invalid environment configuration/);
  });
});
