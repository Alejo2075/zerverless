import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// vite.config.ts doesn't set test.globals, so @testing-library/react's own
// auto-cleanup (which only registers if it finds afterEach as a global) never
// fires — without this, each test's rendered DOM leaks into the next.
afterEach(() => {
  cleanup();
});
