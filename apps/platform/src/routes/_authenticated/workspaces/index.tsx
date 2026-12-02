import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { WorkspaceSummary } from "@zerverless/contracts";
import { useState } from "react";

import { workspacesQueryOptions } from "../../../lib/queries";

export const Route = createFileRoute("/_authenticated/workspaces/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(workspacesQueryOptions()),
  component: WorkspacesHub,
});

type WorkspaceRole = WorkspaceSummary["role"];

const ROLE_BADGE_COLOR: Record<WorkspaceRole, "red" | "blue" | "grey"> = {
  owner: "red",
  admin: "blue",
  member: "grey",
  viewer: "grey",
};

/** Just the multi-workspace picker — a user with exactly one workspace never
 * sees this page at all (the `/` dispatcher sends them straight into it).
 * Exported (not just used via Route.options.component) so it's directly
 * testable without a full router harness. */
export function WorkspacesHub() {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(workspacesQueryOptions());
  const [selected, setSelected] = useState<WorkspaceSummary[]>([]);

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Link to="/onboarding/create-workspace">
              <Button variant="primary">Create workspace</Button>
            </Link>
          }
          counter={`(${data.workspaces.length})`}
          variant="h1"
        >
          Workspaces
        </Header>

        {data.workspaces.length === 0 ? (
          <Container>
            <Box color="text-body-secondary" padding="l" textAlign="center">
              You don&apos;t have a workspace yet.
            </Box>
          </Container>
        ) : (
          <Table
            columnDefinitions={[
              {
                id: "name",
                header: "Name",
                cell: (workspace: WorkspaceSummary) => workspace.name,
                isRowHeader: true,
              },
              {
                id: "role",
                header: "Your role",
                cell: (workspace: WorkspaceSummary) => (
                  <Badge color={ROLE_BADGE_COLOR[workspace.role]}>{workspace.role}</Badge>
                ),
              },
              { id: "slug", header: "Slug", cell: (workspace: WorkspaceSummary) => workspace.slug },
              {
                id: "type",
                header: "Type",
                cell: (workspace: WorkspaceSummary) =>
                  workspace.type === "shared" ? "Shared" : "Personal",
              },
              {
                id: "createdAt",
                header: "Created",
                cell: (workspace: WorkspaceSummary) =>
                  new Date(workspace.createdAt).toLocaleDateString(),
              },
            ]}
            header={
              <Header
                actions={
                  <Button
                    disabled={selected.length === 0}
                    onClick={() =>
                      void navigate({
                        params: { workspaceId: selected[0]!.id },
                        to: "/workspaces/$workspaceId",
                      })
                    }
                    variant="primary"
                  >
                    Open
                  </Button>
                }
              />
            }
            items={data.workspaces}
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
