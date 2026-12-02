import { initEnv } from "./lib/env";

/**
 * Deployed builds carry no endpoints: they read `/config.json`, written by
 * PlatformAssetsStack at deploy time (ADR 036). The app module is imported
 * only after that, because sdk.ts and hosted-ui.ts read `env` on load.
 */
async function bootstrap() {
  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("Root element #root not found.");

  try {
    await initEnv();
  } catch (error) {
    rootElement.textContent =
      error instanceof Error ? error.message : "Zerverless could not load its configuration.";
    throw error;
  }

  const { renderApp } = await import("./app");
  renderApp(rootElement);
}

void bootstrap();
