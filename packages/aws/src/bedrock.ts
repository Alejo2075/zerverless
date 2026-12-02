import { BedrockRuntimeClient, ConverseCommand, type Message } from "@aws-sdk/client-bedrock-runtime";

/**
 * Chat-turn generation for `services/generation` (ADR 021). One `Converse`
 * call per turn — no `ConverseStream`, no token-by-token delivery, matching
 * the rest of this codebase's synchronous request/response convention.
 *
 * Structured output (the "agreed design" the UI renders) comes from Bedrock's
 * tool-use mechanism, not from parsing the model's freeform text reply: the
 * caller registers one tool whose input schema is the structured shape it
 * wants, and reads `structured` off the result when the model invokes it.
 */

export interface ConverseMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ConverseToolResult<TStructured> {
  replyText: string;
  /** Present only on turns where the model actually invoked the tool. */
  structured?: TStructured;
}

export type BedrockFailure =
  | "throttled"
  | "access-denied"
  | "model-not-ready"
  | "validation-error"
  | "unknown";

export class BedrockError extends Error {
  constructor(
    message: string,
    public readonly failure: BedrockFailure,
  ) {
    super(message);
    this.name = "BedrockError";
  }
}

function classify(error: unknown): BedrockFailure {
  const name = error instanceof Error ? error.name : "";
  if (name === "ThrottlingException") return "throttled";
  if (name === "AccessDeniedException") return "access-denied";
  // Returned when the model exists but isn't enabled for the account/region —
  // a one-time manual Bedrock-console step CDK can't perform (see ADR 021).
  if (name === "ModelNotReadyException" || name === "ResourceNotFoundException") {
    return "model-not-ready";
  }
  if (name === "ValidationException") return "validation-error";
  return "unknown";
}

export function createBedrockRuntimeClient(region: string): BedrockRuntimeClient {
  return new BedrockRuntimeClient({ region });
}

function toBedrockMessages(history: ConverseMessage[]): Message[] {
  return history.map((message) => ({
    role: message.role,
    content: [{ text: message.content }],
  }));
}

/** Structurally identical to the SDK's own (unexported) `DocumentType` — avoids reaching into `@smithy/types` for one type. */
export type JsonSchemaValue =
  | null
  | boolean
  | number
  | string
  | JsonSchemaValue[]
  | { [key: string]: JsonSchemaValue };

export interface ConverseWithToolInput {
  modelId: string;
  systemPrompt: string;
  history: ConverseMessage[];
  toolName: string;
  toolDescription: string;
  /** JSON Schema for the tool's input — the structured shape the caller wants back. */
  toolInputSchema: { [key: string]: JsonSchemaValue };
}

/**
 * One Converse turn with a single registered tool. The model is free to
 * reply with text only, or to also (or only) invoke the tool — callers that
 * always want structured output should instruct that in `systemPrompt`
 * (Bedrock has no "force tool use" flag that also allows a text reply).
 */
export async function converseWithTool<TStructured = unknown>(
  client: BedrockRuntimeClient,
  input: ConverseWithToolInput,
): Promise<ConverseToolResult<TStructured>> {
  try {
    const response = await client.send(
      new ConverseCommand({
        modelId: input.modelId,
        system: [{ text: input.systemPrompt }],
        messages: toBedrockMessages(input.history),
        toolConfig: {
          tools: [
            {
              toolSpec: {
                name: input.toolName,
                description: input.toolDescription,
                inputSchema: { json: input.toolInputSchema },
              },
            },
          ],
        },
      }),
    );

    const content = response.output?.message?.content ?? [];
    const replyText = content
      .map((block) => block.text)
      .filter((text): text is string => Boolean(text))
      .join("\n");
    const toolUse = content.find((block) => block.toolUse)?.toolUse;

    return {
      replyText,
      structured: toolUse?.input as TStructured | undefined,
    };
  } catch (error) {
    if (error instanceof BedrockError) throw error;
    const message = error instanceof Error ? error.name : "Converse call failed";
    throw new BedrockError(message, classify(error));
  }
}
