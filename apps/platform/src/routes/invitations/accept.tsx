import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Spinner from "@cloudscape-design/components/spinner";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useEffect, useState } from "react";

import { redirectToSignIn } from "../../auth/hosted-ui";
import { isAuthenticated } from "../../auth/session";
import { identityClient } from "../../lib/sdk";

interface AcceptSearch {
  workspaceId: string;
  invitationId: string;
}

function validateSearch(search: Record<string, unknown>): AcceptSearch {
  return {
    workspaceId: typeof search.workspaceId === "string" ? search.workspaceId : "",
    invitationId: typeof search.invitationId === "string" ? search.invitationId : "",
  };
}

export const Route = createFileRoute("/invitations/accept")({
  validateSearch,
  component: AcceptInvitation,
});

/**
 * Public — no `_authenticated` wrapper — since the whole point is that a
 * brand-new invitee isn't signed in yet when they click the email link.
 * Not-signed-in visitors are bounced to Cognito Hosted UI with this exact
 * URL stashed as `returnTo` (hosted-ui.ts); Cognito's own "Sign up" link
 * covers account creation, and services/identity's PostConfirmation trigger
 * auto-accepts the invitation the moment that signup completes — so by the
 * time they land back here already accepted, this page just confirms it.
 * A returning (already-registered) user instead accepts explicitly, right
 * here, via the same acceptInvitation call.
 */
function AcceptInvitation() {
  const navigate = useNavigate();
  const { workspaceId, invitationId } = Route.useSearch();
  const [status, setStatus] = useState<"checking" | "accepting" | "done" | "error">("checking");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run(): Promise<void> {
      if (!workspaceId || !invitationId) {
        setStatus("error");
        setErrorMessage("This invitation link is missing information — ask for a new one.");
        return;
      }

      if (!isAuthenticated()) {
        const returnTo = `/invitations/accept?workspaceId=${encodeURIComponent(workspaceId)}&invitationId=${encodeURIComponent(invitationId)}`;
        await redirectToSignIn(returnTo);
        return;
      }

      setStatus("accepting");
      try {
        await identityClient.acceptInvitation(workspaceId, invitationId);
        if (cancelled) return;
        setStatus("done");
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        if (error instanceof ApiError && error.code === "INVITATION_NOT_PENDING") {
          // The PostConfirmation trigger already auto-accepted this — not a real failure.
          setStatus("done");
        } else {
          setErrorMessage(
            error instanceof ApiError ? error.message : "Couldn't accept this invitation.",
          );
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, invitationId]);

  if (status === "done") {
    return (
      <Box margin="l" textAlign="center">
        <Alert
          action={
            <Button
              onClick={() =>
                void navigate({ params: { workspaceId }, to: "/workspaces/$workspaceId" })
              }
              variant="primary"
            >
              Go to workspace
            </Button>
          }
          header="You're in"
          type="success"
        >
          You've joined the workspace.
        </Alert>
      </Box>
    );
  }

  if (status === "error") {
    return (
      <Box margin="l">
        <Alert header="Couldn't accept this invitation" type="error">
          {errorMessage}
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
