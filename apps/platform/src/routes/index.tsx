import { createFileRoute, redirect } from "@tanstack/react-router";

import { redirectToSignIn } from "../auth/hosted-ui";
import { isAuthenticated } from "../auth/session";
import { identityClient } from "../lib/sdk";

/** No UI — a pure landing dispatcher. No session → full-page redirect to the
 * Hosted UI. Session but no workspaces yet → straight into onboarding.
 * Session with exactly one workspace → straight into it, skipping the
 * picker. Session with several workspaces → the workspaces hub. */
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    if (!isAuthenticated()) {
      await redirectToSignIn();
      return;
    }

    const { workspaces } = await identityClient.listWorkspaces();
    // `throw: true` throws internally — avoids `throw <non-Error>`, which
    // @typescript-eslint/only-throw-error (correctly) flags otherwise.
    if (workspaces.length === 0) {
      redirect({ to: "/onboarding/get-started", throw: true });
    } else if (workspaces.length === 1) {
      redirect({
        to: "/workspaces/$workspaceId",
        params: { workspaceId: workspaces[0]!.id },
        throw: true,
      });
    } else {
      redirect({ to: "/workspaces", throw: true });
    }
  },
  component: () => null,
});
