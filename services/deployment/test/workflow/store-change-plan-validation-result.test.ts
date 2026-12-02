import type { createS3Client } from "@zerverless/aws";
import { describe, expect, it, vi } from "vitest";

type S3Client = ReturnType<typeof createS3Client>;

import { createStoreChangePlanValidationResultHandler } from "../../src/workflow/store-change-plan-validation-result.js";

const input = {
  changePlanId: "cp_1",
  workspaceId: "ws_1",
  s3Bucket: "bucket",
  s3Prefix: "generated/ws_1/proj_gen_1/",
  validationResult: { key: "validation-results/5f1d.json" },
};

describe("store-change-plan-validation-result workflow step", () => {
  it("reads the report from the execution's own validation-results key, not the plan's files", async () => {
    const report = { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] };
    const send = vi.fn().mockResolvedValue({
      Body: { transformToString: () => Promise.resolve(JSON.stringify(report)) },
    });
    const handler = createStoreChangePlanValidationResultHandler({
      s3: { send } as unknown as S3Client,
    });

    const output = await handler(input);

    expect(output.validation).toEqual(report);
    const command = send.mock.calls[0]?.[0] as { input: { Key: string } };
    expect(command.input.Key).toBe("validation-results/5f1d.json");
  });

  it("fails every check when the report is missing", async () => {
    const send = vi.fn().mockRejectedValue(new Error("NoSuchKey"));
    const handler = createStoreChangePlanValidationResultHandler({
      s3: { send } as unknown as S3Client,
    });

    const output = await handler(input);

    expect(output.validation).toMatchObject({
      cdkSynthPassed: false,
      typeCheckPassed: false,
      testsPassed: false,
    });
  });
});
