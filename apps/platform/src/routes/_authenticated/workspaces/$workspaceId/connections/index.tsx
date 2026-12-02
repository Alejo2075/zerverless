import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { AwsConnectionResponse, AwsConnectionStatusValue } from "@zerverless/contracts";
import { useState } from "react";

import { connectionsQueryOptions } from "../../../../../lib/queries";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/connections/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(connectionsQueryOptions(params.workspaceId)),
  component: () => {
    const { workspaceId } = Route.useParams();
    return <ConnectionsList workspaceId={workspaceId} />;
  },
});

/** Maps a connection's status to the closest Cloudscape indicator type —
 * `degraded` (read works, deploy does not) is deliberately `warning`, not
 * `error`: it is a supported, healthy-enough end state (ADR 004), not a
 * broken connection. */
const STATUS_INDICATOR: Record<AwsConnectionStatusValue, StatusIndicatorProps.Type> = {
  pending: "pending",
  validating: "in-progress",
  connected: "success",
  degraded: "warning",
  failed: "error",
  revoked: "stopped",
};

const STATUS_LABEL: Record<AwsConnectionStatusValue, string> = {
  pending: "Not validated yet",
  validating: "Validating…",
  connected: "Connected",
  degraded: "Read-only",
  failed: "Failed",
  revoked: "Revoked",
};

export function ConnectionsList({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(connectionsQueryOptions(workspaceId));
  const [selected, setSelected] = useState<AwsConnectionResponse[]>([]);

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Link params={{ workspaceId }} to="/workspaces/$workspaceId/connections/new">
              <Button variant="primary">Connect AWS account</Button>
            </Link>
          }
          description="AWS accounts connected here — Zerverless never stores permanent keys, only temporary, revocable access."
          variant="h1"
        >
          AWS accounts
        </Header>

        {data.connections.length === 0 ? (
          <Container>
            <Box padding="l" textAlign="center">
              <SpaceBetween alignItems="center" size="s">
                <Box color="text-body-secondary">No AWS accounts connected yet.</Box>
                <Link params={{ workspaceId }} to="/workspaces/$workspaceId/connections/new">
                  <Button variant="primary">Connect AWS account</Button>
                </Link>
              </SpaceBetween>
            </Box>
          </Container>
        ) : (
          <Table
            columnDefinitions={[
              {
                id: "name",
                header: "Name",
                cell: (connection: AwsConnectionResponse) => connection.displayName,
                isRowHeader: true,
              },
              {
                id: "accountId",
                header: "Account ID",
                cell: (connection: AwsConnectionResponse) => connection.awsAccountId,
              },
              {
                id: "regions",
                header: "Regions",
                cell: (connection: AwsConnectionResponse) => connection.allowedRegions.join(", "),
              },
              {
                id: "status",
                header: "Status",
                cell: (connection: AwsConnectionResponse) => (
                  <StatusIndicator type={STATUS_INDICATOR[connection.status]}>
                    {STATUS_LABEL[connection.status]}
                  </StatusIndicator>
                ),
              },
              {
                id: "createdAt",
                header: "Connected on",
                cell: (connection: AwsConnectionResponse) =>
                  new Date(connection.createdAt).toLocaleDateString(),
              },
            ]}
            header={
              <Header
                actions={
                  <Button
                    disabled={selected.length === 0}
                    onClick={() =>
                      void navigate({
                        params: { workspaceId, connectionId: selected[0]!.id },
                        to: "/workspaces/$workspaceId/connections/$connectionId",
                      })
                    }
                    variant="primary"
                  >
                    View details
                  </Button>
                }
                counter={`(${data.connections.length})`}
              >
                AWS accounts
              </Header>
            }
            items={data.connections}
            onSelectionChange={(event) => setSelected([...event.detail.selectedItems])}
            selectedItems={selected}
            selectionType="single"
            trackBy="id"
            variant="container"
          />
        )}
      </SpaceBetween>
    </Box>
  );
}
