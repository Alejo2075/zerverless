import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import type { ApplicationSpec } from "@zerverless/domain";
import { describe, expect, it, vi } from "vitest";

import { createPlanProjectFilesHandler } from "../../src/workflow/plan-project-files.js";

const spec: ApplicationSpec = {
  summary: "An API that stores orders",
  features: [],
  resources: [
    { logicalName: "OrdersTable", service: "dynamodb", purpose: "Stores orders." },
    { logicalName: "CreateOrder", service: "lambda", purpose: "Handles creation." },
  ],
  relationships: [],
  estimatedAwsCostImpact: "Under $5/month.",
  estimatedUsage: "A few credits.",
  openQuestions: [],
  ready: true,
};

describe("plan-project-files workflow step", () => {
  it("returns the planned file manifest and carries context forward", async () => {
    const send = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            {
              toolUse: {
                name: "plan_project_files",
                input: {
                  files: [
                    { path: "bin/app.ts", purpose: "CDK entry point." },
                    { path: "src/stacks/app-stack.ts", purpose: "Declares OrdersTable and CreateOrder." },
                    { path: "src/handlers/create-order.ts", purpose: "Handles order creation." },
                  ],
                },
              },
            },
          ],
        },
      },
    });

    const handler = createPlanProjectFilesHandler({
      bedrock: { send } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      bucket: "test-artifacts-bucket",
    });

    const output = await handler({
      generatedProjectId: "proj_gen_1",
      generationSessionId: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "dev",
      spec,
    });

    expect(output.s3Bucket).toBe("test-artifacts-bucket");
    expect(output.s3Prefix).toBe("generated/ws_1/proj_gen_1/");
    expect(output.plannedFiles).toHaveLength(3);
    expect(output.spec).toEqual(spec);
  });

  it("throws when the model produces no file plan, so the workflow fails cleanly", async () => {
    const send = vi.fn().mockResolvedValue({ output: { message: { content: [{ text: "Not sure." }] } } });

    const handler = createPlanProjectFilesHandler({
      bedrock: { send } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      bucket: "test-artifacts-bucket",
    });

    await expect(
      handler({
        generatedProjectId: "proj_gen_1",
        generationSessionId: "gen_1",
        workspaceId: "ws_1",
        projectId: "proj_1",
        environmentName: "dev",
        spec,
      }),
    ).rejects.toThrow("Planning did not produce any files");
  });

  it("rejects a plan containing a path that escapes the project", async () => {
    const send = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            {
              toolUse: {
                name: "plan_project_files",
                input: {
                  files: [
                    { path: "bin/app.ts", purpose: "CDK entry point." },
                    { path: "../../buildspec.yml", purpose: "Injected." },
                  ],
                },
              },
            },
          ],
        },
      },
    });
    const handler = createPlanProjectFilesHandler({
      bedrock: { send } as unknown as BedrockRuntimeClient,
      modelId: "test-model",
      bucket: "test-artifacts-bucket",
    });

    await expect(
      handler({
        generatedProjectId: "proj_gen_1",
        generationSessionId: "gen_1",
        workspaceId: "ws_1",
        projectId: "proj_1",
        environmentName: "dev",
        spec,
      }),
    ).rejects.toThrow(/not allowed/);
  });
});
