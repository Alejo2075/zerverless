import { defineConfig } from "vitest/config";

/**
 * Every handler module wires its Lambda-runtime dependencies at module scope
 * via loadDiscoveryServiceEnv() — importing a handler's exported factory for a
 * unit test still runs that top-level code, so these must exist for the whole
 * test run. Same reasoning as services/connections' config.
 */
export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      DISCOVERY_WORKFLOW_ARN: "arn:aws:states:eu-west-1:111111111111:stateMachine:test-workflow",
    },
  },
});
