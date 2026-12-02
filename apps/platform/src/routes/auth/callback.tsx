import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Spinner from "@cloudscape-design/components/spinner";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { consumeStashedPkce, exchangeCodeForTokens } from "../../auth/hosted-ui";
import { setSession } from "../../auth/session";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallback,
});

/** `returnTo` round-trips through sessionStorage and a Cognito redirect —
 * only ever a same-app path we constructed ourselves (e.g. the invitation
 * accept link), but validated defensively here anyway: must be a single
 * absolute path, never `//…`/`/\…` (browsers treat those as protocol-relative
 * external URLs) and never an absolute URL with its own scheme. */
function safeReturnTo(returnTo: string | undefined): string {
  if (
    typeof returnTo === "string" &&
    returnTo.startsWith("/") &&
    !returnTo.startsWith("//") &&
    !returnTo.startsWith("/\\")
  ) {
    return returnTo;
  }
  return "/";
}

/** Exported (not just used via Route.options.component) so it's directly
 * testable with a mocked useNavigate, without a full router harness. */
export function AuthCallback() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run(): Promise<void> {
      const params = new URLSearchParams(window.location.search);
      const errorParam = params.get("error");
      if (errorParam) {
        setError(params.get("error_description") ?? errorParam);
        return;
      }

      const code = params.get("code");
      const state = params.get("state");
      const stashed = consumeStashedPkce();
      if (!code || !state || !stashed || stashed.state !== state) {
        setError("Sign-in couldn't be verified. Please try signing in again.");
        return;
      }

      try {
        const session = await exchangeCodeForTokens(code, stashed.verifier);
        if (cancelled) return;
        setSession(session);
        await navigate({ to: safeReturnTo(stashed.returnTo) });
      } catch {
        if (!cancelled) setError("Sign-in failed. Please try signing in again.");
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (error) {
    return (
      <Box margin="l">
        <Alert header="Sign-in failed" type="error">
          {error}
        </Alert>
      </Box>
    );
  }

  return (
    <Box margin="l" textAlign="center">
      <Spinner size="large" />
    </Box>
  );
}
