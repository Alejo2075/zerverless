import { describe, expect, it } from "vitest";

import { assertSafeProjectPaths, isSafeProjectPath } from "../src/index.js";

describe("isSafeProjectPath", () => {
  it.each([
    "package.json",
    "src/handlers/create-order.ts",
    "test/create-order.test.ts",
    ".gitignore",
    "bin/app.ts",
  ])("accepts %s", (path) => expect(isSafeProjectPath(path)).toBe(true));

  it.each([
    "",
    "../outside.ts",
    "src/../../etc/passwd",
    "/etc/passwd",
    "src\\handler.ts",
    "src//double.ts",
    "./src/a.ts",
    "src/a b.ts",
    `${"a/".repeat(13)}x.ts`,
    "x".repeat(201),
  ])("rejects %j", (path) => expect(isSafeProjectPath(path)).toBe(false));

  it("names the unsafe paths", () => {
    expect(() => assertSafeProjectPaths(["ok.ts", "../evil.sh"])).toThrow(/"\.\.\/evil\.sh"/);
  });
});
