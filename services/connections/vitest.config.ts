import { defineConfig } from "vitest/config";

/**
 * Every handler module wires its Lambda-runtime dependencies at module scope
 * via loadConnectionsServiceEnv() — importing a handler's exported factory
 * for a unit test still runs that top-level code, so these must exist for the
 * whole test run. Same reasoning as services/identity's config; the values
 * are deliberately obvious fakes.
 */
export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      ZERVERLESS_ACCOUNT_ID: "111111111111",
      ZERVERLESS_STAGE: "dev",
      TEMPLATE_BASE_URL: "https://example.test",
    },
  },
});
