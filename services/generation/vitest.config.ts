import { defineConfig } from "vitest/config";

/**
 * Every handler module wires its Lambda-runtime dependencies at module scope
 * via loadGenerationServiceEnv() — importing a handler's exported factory for
 * a unit test still runs that top-level code, so these must exist for the
 * whole test run. Same reasoning as services/discovery's config.
 */
export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      ARTIFACTS_BUCKET_NAME: "test-artifacts-bucket",
      BEDROCK_PLANNING_MODEL_ID: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
      BEDROCK_CODEGEN_MODEL_ID: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
      CODEBUILD_PROJECT_NAME: "test-codebuild-project",
      GENERATION_WORKFLOW_ARN:
        "arn:aws:states:eu-west-1:111111111111:stateMachine:test-generation-workflow",
    },
  },
});
