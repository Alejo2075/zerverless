import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    // Must come before react() — generates routeTree.gen.ts from src/routes/.
    // Tests live alongside their route (e.g. routes/auth/callback.test.tsx) —
    // exclude them from route-file scanning.
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routeFileIgnorePattern: "\\.test\\.tsx$",
    }),
    react(),
  ],
  server: {
    // Must match a localDevOrigins entry in zerverless.config.json (default for dev).
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    // Matches the dev port above so origin-derived values (e.g. the OAuth
    // callback URL) behave the same in tests as they do in real dev.
    environmentOptions: { jsdom: { url: "http://localhost:5173" } },
    setupFiles: ["./src/test/setup.ts"],
    // A cold first render of a Suspense-boundary route component (dynamic
    // import + full Cloudscape tree) occasionally exceeds vitest's 5s
    // default on a slower/colder CI runner even though it's fast locally —
    // give every test more headroom rather than special-case the file. 15s
    // wasn't enough on GitHub's 2-vCPU runners while Turbo runs every
    // package's tests in parallel.
    testTimeout: 60000,
    env: {
      VITE_API_BASE_URL: "https://api.test.example.com",
      VITE_USER_POOL_ID: "us-east-1_testpool",
      VITE_USER_POOL_CLIENT_ID: "test-client-id",
      VITE_COGNITO_HOSTED_UI_DOMAIN: "https://test-domain.auth.us-east-1.amazoncognito.com",
      VITE_AWS_REGION: "us-east-1",
    },
  },
});
