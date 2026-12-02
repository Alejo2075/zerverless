import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      EVIDENCE_BUCKET_NAME: "test-evidence-bucket",
      BEDROCK_ANALYSIS_MODEL_ID: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
      BEDROCK_CODEGEN_MODEL_ID: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
      INVESTIGATION_WORKFLOW_ARN: "arn:aws:states:eu-west-1:111111111111:stateMachine:test-investigation-workflow",
    },
  },
});
