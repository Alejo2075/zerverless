import { defineConfig } from "vitest/config";

/**
 * Stack tests synth real NodejsFunction constructs, which esbuild-bundles
 * Lambda code on first use per test file. That's fast on a warm local
 * cache but can exceed vitest's 5s default on a cold CI runner (observed:
 * identity-stack.test.ts's first test timing out in CI while passing
 * locally) — raise it repo-wide for this package rather than per test.
 * 20s still wasn't enough under CI load for a six-Lambda stack
 * (connections-service-stack.test.ts), and 40s wasn't enough for the
 * first synth of deployment-service-stack.test.ts on a fresh clone with no
 * esbuild cache (~48s). Each file caches its synth, so only the first test
 * pays this; 120s keeps cold CI runners green.
 */
export default defineConfig({
  test: {
    testTimeout: 120_000,
  },
});
