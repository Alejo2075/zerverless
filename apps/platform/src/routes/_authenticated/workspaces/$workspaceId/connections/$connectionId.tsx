import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { ConnectionSetup } from "../../../../../components/connection-setup";
import { connectionsClient } from "../../../../../lib/sdk";

function connectionQueryOptions(workspaceId: string, connectionId: string) {
  return queryOptions({
    queryKey: ["aws-connection", workspaceId, connectionId],
    queryFn: () => connectionsClient.getAwsConnection(workspaceId, connectionId),
  });
}

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/connections/$connectionId",
)({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      connectionQueryOptions(params.workspaceId, params.connectionId),
    ),
  component: () => {
    const { workspaceId, connectionId } = Route.useParams();
    return <ConnectionDetail connectionId={connectionId} workspaceId={workspaceId} />;
  },
});

export function ConnectionDetail({
  workspaceId,
  connectionId,
}: {
  workspaceId: string;
  connectionId: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: setup } = useSuspenseQuery(connectionQueryOptions(workspaceId, connectionId));
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete(): Promise<void> {
    setDeleteError(null);
    setDeleting(true);
    try {
      await connectionsClient.deleteAwsConnection(workspaceId, connectionId);
      await queryClient.invalidateQueries({ queryKey: ["aws-connections", workspaceId] });
      await navigate({
        to: "/workspaces/$workspaceId/connections",
        params: { workspaceId },
      });
    } catch (error) {
      setDeleteError(
        error instanceof ApiError ? error.message : "Could not disconnect this account. Try again.",
      );
      setDeleting(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Button onClick={() => setConfirmingDelete(true)} variant="normal">
              Disconnect
            </Button>
          }
          description={`Account ${setup.connection.awsAccountId}`}
          variant="h1"
        >
          {setup.connection.displayName}
        </Header>

        <ConnectionSetup setup={setup} workspaceId={workspaceId} />
      </SpaceBetween>

      <Modal
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setConfirmingDelete(false)} variant="link">
              Cancel
            </Button>
            <Button loading={deleting} onClick={() => void handleDelete()} variant="primary">
              Disconnect
            </Button>
          </SpaceBetween>
        }
        header="Disconnect this AWS account?"
        onDismiss={() => setConfirmingDelete(false)}
        visible={confirmingDelete}
      >
        <SpaceBetween size="s">
          <Box>
            This revokes the connection. Any environment still assigned to it must be reassigned
            first.
          </Box>
          {deleteError && <Alert type="error">{deleteError}</Alert>}
        </SpaceBetween>
      </Modal>
    </Box>
  );
}
