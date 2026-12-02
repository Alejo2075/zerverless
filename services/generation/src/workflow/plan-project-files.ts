import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { converseWithTool, createBedrockRuntimeClient } from "@zerverless/aws";
import type { JsonSchemaValue } from "@zerverless/aws";
import { buildReferenceSnippets } from "@zerverless/blueprints";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { assertSafeProjectPaths } from "@zerverless/domain";
import type { ApplicationSpec } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

export interface PlannedFile {
  path: string;
  purpose: string;
}

export interface PlanProjectFilesInput {
  generatedProjectId: string;
  generationSessionId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  spec: ApplicationSpec;
}

/**
 * The first of two AI-driven generation steps (ADR 025): decides WHICH files
 * a real project needs and what each is for, without writing content yet.
 * `GenerateFileContents` (the Map state that follows) fans out one Bedrock
 * call per planned file. `spec`/`generationSessionId` carry forward
 * unchanged so later steps don't need a second lookup.
 */
export interface PlanProjectFilesOutput {
  generatedProjectId: string;
  generationSessionId: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  spec: ApplicationSpec;
  s3Bucket: string;
  s3Prefix: string;
  plannedFiles: PlannedFile[];
}

const PLAN_TOOL_SCHEMA: { [key: string]: JsonSchemaValue } = {
  type: "object",
  properties: {
    files: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          purpose: { type: "string" },
        },
        required: ["path", "purpose"],
      },
    },
  },
  required: ["files"],
};

function buildSystemPrompt(): string {
  const examples = buildReferenceSnippets()
    .map((snippet) => `### ${snippet.title}\n\`\`\`ts\n${snippet.content}\`\`\``)
    .join("\n\n");

  return `You are Zerverless's code-generation planner. Given an agreed application design, decide exactly which files a real AWS CDK TypeScript project needs and what each file's purpose is. Do not write file content yet — only the plan.

Always include: "package.json" (with real "aws-cdk-lib"/"constructs"/"aws-cdk" dependencies and a "test" script that runs vitest), "tsconfig.json", "cdk.json" (app: "npx tsx bin/app.ts"), a CDK app entry point (bin/app.ts), a CDK stack (src/stacks/app-stack.ts) declaring every resource in the design, a README.md, and for every "lambda" resource a handler file (src/handlers/<kebab-case-name>.ts) that will implement its real business logic, plus a matching test file (test/<kebab-case-name>.test.ts). This project must genuinely install, typecheck, and synthesize with a real "npm install && npx tsc --noEmit && npx cdk synth" — it is validated that way before being shown to the user.

The examples below show the conventions and file shape this codebase expects — follow their structure and style, but do not copy them literally. A later step writes each file's actual content, specific to this design.

${examples}

Call the "plan_project_files" tool with the full file list once you're done.`;
}

export function createPlanProjectFilesHandler(deps: {
  bedrock: BedrockRuntimeClient;
  modelId: string;
  bucket: string;
}) {
  return async (input: PlanProjectFilesInput): Promise<PlanProjectFilesOutput> => {
    const s3Prefix = `generated/${input.workspaceId}/${input.generatedProjectId}/`;

    const result = await converseWithTool<{ files: PlannedFile[] }>(deps.bedrock, {
      modelId: deps.modelId,
      systemPrompt: buildSystemPrompt(),
      history: [{ role: "user", content: JSON.stringify(input.spec) }],
      toolName: "plan_project_files",
      toolDescription: "Propose the full file plan for the generated project.",
      toolInputSchema: PLAN_TOOL_SCHEMA,
    });

    const plannedFiles = result.structured?.files ?? [];
    if (plannedFiles.length === 0) {
      throw new Error("Planning did not produce any files to generate.");
    }
    assertSafeProjectPaths(plannedFiles.map((file) => file.path));

    return {
      generatedProjectId: input.generatedProjectId,
      generationSessionId: input.generationSessionId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      environmentName: input.environmentName,
      spec: input.spec,
      s3Bucket: deps.bucket,
      s3Prefix,
      plannedFiles,
    };
  };
}

const env = loadGenerationServiceEnv();
createTelemetry("generation-plan-project-files");

export const handler = createPlanProjectFilesHandler({
  bedrock: createBedrockRuntimeClient(process.env.AWS_REGION ?? "us-east-1"),
  modelId: env.BEDROCK_PLANNING_MODEL_ID,
  bucket: env.ARTIFACTS_BUCKET_NAME,
});
