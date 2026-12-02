import "@cloudscape-design/global-styles/index.css";
import "@fontsource-variable/inter";
import "./theme/overrides.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { queryClient } from "./lib/query-client";
import { routeTree } from "./routeTree.gen";
import { initializeCloudscapeTheme } from "./theme/cloudscape-theme";

initializeCloudscapeTheme();

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  context: { queryClient },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface HistoryState {
    /** One-shot flag set by the "create project" form's navigate() call so
     * the project home can show a "Project created" alert only right after
     * creation, not on every visit. */
    projectCreated?: boolean;
  }
}

export function renderApp(rootElement: HTMLElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
