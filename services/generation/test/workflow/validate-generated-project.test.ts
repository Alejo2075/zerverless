import type { S3Client } from "@aws-sdk/client-s3";
import type { ApplicationSpec } from "@zerverless/domain";
import { describe, expect, it, vi } from "vitest";

import { createValidateGeneratedProjectHandler } from "../../src/workflow/validate-generated-project.js";

const spec: ApplicationSpec = {
  summary: "test",
  features: [],
  resources: [],
  relationships: [],
  estimatedAwsCostImpact: "",
  estimatedUsage: "",
  openQuestions: [],
  ready: true,
};

const baseInput = {
  generatedProjectId: "proj_gen_1",
  generationSessionId: "gen_1",
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "dev",
  spec,
  s3Bucket: "bucket",
  s3Prefix: "generated/ws_1/proj_gen_1/",
  validationResult: { key: "validation-results/0b9c1f2e.json" },
};

function s3ReturningReport(report: unknown): S3Client {
  return {
    send: vi.fn().mockResolvedValue({
      Body: { transformToString: () => Promise.resolve(JSON.stringify(report)) },
    }),
  } as unknown as S3Client;
}

describe("validate-generated-project workflow step", () => {
  it("reads the real CodeBuild validation report from S3 and reshapes the file manifest", async () => {
    const s3 = s3ReturningReport({
      cdkSynthPassed: true,
      typeCheckPassed: true,
      testsPassed: true,
      messages: ["All checks passed."],
    });
    const handler = createValidateGeneratedProjectHandler({ s3 });

    const output = await handler({
      ...baseInput,
      fileResults: [
        { path: "bin/app.ts", sizeBytes: 100 },
        { path: "src/stacks/app-stack.ts", sizeBytes: 200 },
      ],
    });

    const getObject = (s3.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { input: { Key: string } };
    expect(getObject.input.Key).toBe("validation-results/0b9c1f2e.json");
    expect(output.validation.cdkSynthPassed).toBe(true);
    expect(output.validation.typeCheckPassed).toBe(true);
    expect(output.files).toEqual([
      { path: "bin/app.ts", sizeBytes: 100 },
      { path: "src/stacks/app-stack.ts", sizeBytes: 200 },
    ]);
  });

  it("surfaces a real synth/typecheck failure from the report", async () => {
    const s3 = s3ReturningReport({
      cdkSynthPassed: false,
      typeCheckPassed: false,
      testsPassed: false,
      messages: ["cdk synth failed: Error: OrdersTable is not defined"],
    });
    const handler = createValidateGeneratedProjectHandler({ s3 });

    const output = await handler({ ...baseInput, fileResults: [{ path: "bin/app.ts", sizeBytes: 100 }] });

    expect(output.validation.typeCheckPassed).toBe(false);
    expect(output.validation.messages.some((m) => m.includes("OrdersTable"))).toBe(true);
  });

  it("excludes failed-to-generate files from the manifest and forces a failed status", async () => {
    const s3 = s3ReturningReport({
      cdkSynthPassed: true,
      typeCheckPassed: true,
      testsPassed: true,
      messages: ["All checks passed."],
    });
    const handler = createValidateGeneratedProjectHandler({ s3 });

    const output = await handler({
      ...baseInput,
      fileResults: [
        { path: "bin/app.ts", sizeBytes: 100 },
        { path: "src/handlers/create-order.ts", sizeBytes: 0, error: "model unavailable" },
      ],
    });

    expect(output.files).toEqual([{ path: "bin/app.ts", sizeBytes: 100 }]);
    expect(output.validation.typeCheckPassed).toBe(false);
    expect(output.validation.messages.some((m) => m.includes("create-order.ts"))).toBe(true);
  });

  it("fails safe when the validation report is missing", async () => {
    const s3 = { send: vi.fn().mockRejectedValue(new Error("not found")) } as unknown as S3Client;
    const handler = createValidateGeneratedProjectHandler({ s3 });

    const output = await handler({ ...baseInput, fileResults: [{ path: "bin/app.ts", sizeBytes: 100 }] });

    expect(output.validation.typeCheckPassed).toBe(false);
    expect(output.validation.messages.some((m) => m.includes("Validation report"))).toBe(true);
  });
});
