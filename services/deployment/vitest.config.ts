import { defineConfig } from "vitest/config";

/**
 * Every handler module wires its Lambda-runtime dependencies at module scope
 * via loadDeploymentServiceEnv() — same reasoning as services/generation's
 * copy of this file.
 */
export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      DEPLOYMENT_VALIDATE_PROJECT_NAME: "test-deployment-validate",
      DEPLOYMENT_DEPLOY_PROJECT_NAME: "test-deployment-deploy",
      CHANGE_PLAN_VALIDATION_WORKFLOW_ARN:
        "arn:aws:states:eu-west-1:111111111111:stateMachine:test-change-plan-validation",
    },
  },
});
