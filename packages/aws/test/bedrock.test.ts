import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it, vi } from "vitest";

import { converseWithTool } from "../src/bedrock.js";
import type { BedrockError } from "../src/bedrock.js";

function fakeClient(send: ReturnType<typeof vi.fn>): BedrockRuntimeClient {
  return { send } as unknown as BedrockRuntimeClient;
}

const baseInput = {
  modelId: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
  systemPrompt: "You are a helpful assistant.",
  history: [{ role: "user" as const, content: "hi" }],
  toolName: "propose",
  toolDescription: "Propose something.",
  toolInputSchema: { type: "object", properties: {} },
};

describe("converseWithTool", () => {
  it("returns the reply text and structured tool input for a small schema", async () => {
    const send = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            { text: "Here you go." },
            { toolUse: { name: "propose", input: { ready: true } } },
          ],
        },
      },
    });

    const result = await converseWithTool<{ ready: boolean }>(fakeClient(send), baseInput);

    expect(result.replyText).toBe("Here you go.");
    expect(result.structured).toEqual({ ready: true });
  });

  it("round-trips a large, deeply nested tool input without truncation — ADR 025's per-project file-plan/content payloads", async () => {
    const files = Array.from({ length: 40 }, (_, i) => ({
      path: `src/handlers/handler-${String(i)}.ts`,
      content: "x".repeat(2000),
    }));
    const send = vi.fn().mockResolvedValue({
      output: {
        message: { content: [{ toolUse: { name: "write_project_files", input: { files } } }] },
      },
    });

    const result = await converseWithTool<{ files: { path: string; content: string }[] }>(
      fakeClient(send),
      baseInput,
    );

    expect(result.structured?.files).toHaveLength(40);
    expect(result.structured?.files[39]?.content).toHaveLength(2000);
  });

  it("returns no structured field when the model replies with text only", async () => {
    const send = vi.fn().mockResolvedValue({
      output: { message: { content: [{ text: "Just chatting." }] } },
    });

    const result = await converseWithTool(fakeClient(send), baseInput);

    expect(result.replyText).toBe("Just chatting.");
    expect(result.structured).toBeUndefined();
  });

  it("classifies a retired/not-yet-enabled model as model-not-ready", async () => {
    const error = new Error("not found");
    error.name = "ResourceNotFoundException";
    const send = vi.fn().mockRejectedValue(error);

    await expect(converseWithTool(fakeClient(send), baseInput)).rejects.toMatchObject({
      failure: "model-not-ready",
    } satisfies Partial<BedrockError>);
  });

  it("classifies a throttling error as throttled", async () => {
    const error = new Error("slow down");
    error.name = "ThrottlingException";
    const send = vi.fn().mockRejectedValue(error);

    await expect(converseWithTool(fakeClient(send), baseInput)).rejects.toMatchObject({
      failure: "throttled",
    } satisfies Partial<BedrockError>);
  });
});
