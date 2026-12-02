import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import type { S3Client } from "@aws-sdk/client-s3";
import type { ApplicationSpec } from "@zerverless/domain";
import { describe, expect, it, vi } from "vitest";

import { createGenerateFileContentHandler } from "../../src/workflow/generate-file-content.js";

const spec: ApplicationSpec = {
  summary: "An API that stores orders",
  features: [],
  resources: [{ logicalName: "CreateOrder", service: "lambda", purpose: "Handles creation." }],
  relationships: [],
  estimatedAwsCostImpact: "Under $5/month.",
  estimatedUsage: "A few credits.",
  openQuestions: [],
  ready: true,
};

const baseInput = {
  generatedProjectId: "proj_gen_1",
  workspaceId: "ws_1",
  spec,
  s3Bucket: "test-artifacts-bucket",
  s3Prefix: "generated/ws_1/proj_gen_1/",
  allPlannedFiles: [{ path: "src/handlers/create-order.ts", purpose: "Handles creation." }],
  file: { path: "src/handlers/create-order.ts", purpose: "Handles creation." },
};

describe("generate-file-content workflow step", () => {
  it("writes the generated content to S3 and returns the size manifest entry", async () => {
    const bedrockSend = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [{ toolUse: { name: "write_file_content", input: { content: "export const handler = () => {};" } } }],
        },
      },
    });
    const s3Send = vi.fn().mockResolvedValue({});

    const handler = createGenerateFileContentHandler({
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      s3: { send: s3Send } as unknown as S3Client,
    });

    const result = await handler(baseInput);

    expect(result.path).toBe("src/handlers/create-order.ts");
    expect(result.sizeBytes).toBeGreaterThan(0);
    expect(result.error).toBeUndefined();
    expect(s3Send).toHaveBeenCalledTimes(1);
  });

  it("returns a soft-failure record (does not throw) when the model returns no content", async () => {
    const bedrockSend = vi.fn().mockResolvedValue({ output: { message: { content: [{ text: "unsure" }] } } });
    const s3Send = vi.fn();

    const handler = createGenerateFileContentHandler({
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      s3: { send: s3Send } as unknown as S3Client,
    });

    const result = await handler(baseInput);

    expect(result.sizeBytes).toBe(0);
    expect(result.error).toBeDefined();
    expect(s3Send).not.toHaveBeenCalled();
  });

  it("returns a soft-failure record (does not throw) when the Bedrock call itself fails — one bad file can't fail the whole generation", async () => {
    const bedrockSend = vi.fn().mockRejectedValue(new Error("model unavailable"));
    const s3Send = vi.fn();

    const handler = createGenerateFileContentHandler({
      bedrock: { send: bedrockSend } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      s3: { send: s3Send } as unknown as S3Client,
    });

    const result = await handler(baseInput);

    expect(result.sizeBytes).toBe(0);
    expect(result.error).toBeTruthy();
  });
});
