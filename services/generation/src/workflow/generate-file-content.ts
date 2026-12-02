import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { converseWithTool, createBedrockRuntimeClient, createS3Client, putObject } from "@zerverless/aws";
import type { JsonSchemaValue } from "@zerverless/aws";
import { buildReferenceSnippets } from "@zerverless/blueprints";
import { loadGenerationServiceEnv } from "@zerverless/config";
import type { ApplicationSpec } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import type { PlannedFile } from "./plan-project-files.js";

export interface GenerateFileContentInput {
  generatedProjectId: string;
  workspaceId: string;
  spec: ApplicationSpec;
  s3Bucket: string;
  s3Prefix: string;
  /** The full plan, for cross-file coherence (e.g. import paths) — not just this branch's file. */
  allPlannedFiles: PlannedFile[];
  /** This Map branch's one file to generate. */
  file: PlannedFile;
}

/**
 * One Map branch per planned file (ADR 025) — mirrors discovery's
 * `CollectResources` pattern (ADR 018): a bad file's own Bedrock call is
 * caught and turned into an error result *inside this handler*, not via a
 * Step Functions Catch, so one broken file never fails the whole
 * generation. Only the manifest (path + size, or path + error) crosses
 * Step Functions state — content is written straight to S3 (ADR 024).
 */
export interface GenerateFileContentOutput {
  path: string;
  sizeBytes: number;
  error?: string;
}

const CONTENT_TOOL_SCHEMA: { [key: string]: JsonSchemaValue } = {
  type: "object",
  properties: { content: { type: "string" } },
  required: ["content"],
};

function buildSystemPrompt(allPlannedFiles: PlannedFile[]): string {
  const manifest = allPlannedFiles.map((planned) => `- ${planned.path}: ${planned.purpose}`).join("\n");
  const examples = buildReferenceSnippets()
    .map((snippet) => `### ${snippet.title}\n\`\`\`ts\n${snippet.content}\`\`\``)
    .join("\n\n");

  return `You are Zerverless's code generator. Write the COMPLETE content of exactly one file for a real, working AWS CDK TypeScript project — no placeholders, no "not implemented yet" stubs. The file must be internally consistent with the rest of the project below.

Full project file plan (for import paths and cross-file coherence):
${manifest}

The examples below show the conventions and file shape this codebase expects — follow their structure and style, but write content specific to this design, not the literal example.

${examples}

Call the "write_file_content" tool with the file's complete content once you're done.`;
}

export function createGenerateFileContentHandler(deps: {
  bedrock: BedrockRuntimeClient;
  modelId: string;
  s3: ReturnType<typeof createS3Client>;
}) {
  return async (input: GenerateFileContentInput): Promise<GenerateFileContentOutput> => {
    try {
      const result = await converseWithTool<{ content: string }>(deps.bedrock, {
        modelId: deps.modelId,
        systemPrompt: buildSystemPrompt(input.allPlannedFiles),
        history: [
          {
            role: "user",
            content: `Application design:\n${JSON.stringify(input.spec)}\n\nGenerate this file:\nPath: ${input.file.path}\nPurpose: ${input.file.purpose}`,
          },
        ],
        toolName: "write_file_content",
        toolDescription: "Provide the complete content for this one file.",
        toolInputSchema: CONTENT_TOOL_SCHEMA,
      });

      const content = result.structured?.content;
      if (!content) {
        return { path: input.file.path, sizeBytes: 0, error: "Model did not return file content." };
      }

      const key = `${input.s3Prefix}${input.file.path}`;
      await putObject(deps.s3, input.s3Bucket, key, content);
      return { path: input.file.path, sizeBytes: Buffer.byteLength(content, "utf8") };
    } catch (error) {
      return {
        path: input.file.path,
        sizeBytes: 0,
        error: error instanceof Error ? error.message : "Unknown error generating this file.",
      };
    }
  };
}

const env = loadGenerationServiceEnv();
createTelemetry("generation-generate-file-content");

export const handler = createGenerateFileContentHandler({
  bedrock: createBedrockRuntimeClient(process.env.AWS_REGION ?? "us-east-1"),
  modelId: env.BEDROCK_CODEGEN_MODEL_ID,
  s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
});
