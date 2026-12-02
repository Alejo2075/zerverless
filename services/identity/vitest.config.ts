import { defineConfig } from "vitest/config";

/**
 * Every handler module wires its Lambda-runtime dependencies (table, event
 * bus, Cognito ids) at module scope via loadIdentityServiceEnv() — importing
 * a handler's exported `createXHandler` factory for a unit test still runs
 * that top-level code, so these env vars must exist for the whole test run.
 */
export default defineConfig({
  test: {
    env: {
      TABLE_NAME: "test-table",
      GSI1_NAME: "GSI1",
      EVENT_BUS_NAME: "test-bus",
      USER_POOL_ID: "test-pool",
      USER_POOL_CLIENT_ID: "test-client",
      EMAIL_FROM_ADDRESS: "no-reply@test.example.com",
      PLATFORM_URL: "https://app.test.example.com",
    },
  },
});
