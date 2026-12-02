import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { ProjectResponse } from "@zerverless/contracts";
import { useState } from "react";

import {
  connectionsQueryOptions,
  membersQueryOptions,
  projectsQueryOptions,
} from "../../../../lib/queries";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(projectsQueryOptions(params.workspaceId)),
  component: () => {
    const { workspaceId } = Route.useParams();
    return <WorkspaceHome workspaceId={workspaceId} />;
  },
});

/** Exported (not just used via Route.options.component) so it's directly
 * testable without a full router harness. */
export function WorkspaceHome({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(projectsQueryOptions(workspaceId));
  // Best-effort — these two only feed the stat row, so a slow/failed fetch
  // shouldn't block the page the way the (suspended) project list does.
  const { data: connectionsData } = useQuery(connectionsQueryOptions(workspaceId));
  const { data: membersData } = useQuery(membersQueryOptions(workspaceId));
  const [selected, setSelected] = useState<ProjectResponse[]>([]);

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Link params={{ workspaceId }} to="/workspaces/$workspaceId/connections">
                <Button>AWS accounts</Button>
              </Link>
              <Link params={{ workspaceId }} to="/workspaces/$workspaceId/projects/new">
                <Button variant="primary">Create project</Button>
              </Link>
            </SpaceBetween>
          }
          variant="h1"
        >
          Workspace overview
        </Header>

        <Container>
          <ColumnLayout borders="vertical" columns={3} variant="text-grid">
            <StatCard
              href={`/workspaces/${workspaceId}`}
              label="Projects"
              value={data.projects.length}
            />
            <StatCard
              href={`/workspaces/${workspaceId}/connections`}
              label="AWS accounts"
              value={connectionsData?.connections.length}
            />
            <StatCard
              href={`/workspaces/${workspaceId}/members`}
              label="Members"
              value={membersData?.members.length}
            />
          </ColumnLayout>
        </Container>

        {data.projects.length === 0 ? (
          <Container header={<Header variant="h2">Projects</Header>}>
            <Box padding="l" textAlign="center">
              <SpaceBetween alignItems="center" size="s">
                <Box color="text-body-secondary">Nothing here yet.</Box>
                <Link params={{ workspaceId }} to="/workspaces/$workspaceId/projects/new">
                  <Button variant="primary">Create project</Button>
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
                cell: (project: ProjectResponse) => project.name,
                isRowHeader: true,
              },
              { id: "slug", header: "Slug", cell: (project: ProjectResponse) => project.slug },
              {
                id: "createdAt",
                header: "Created",
                cell: (project: ProjectResponse) => new Date(project.createdAt).toLocaleDateString(),
              },
            ]}
            header={
              <Header
                actions={
                  <Button
                    disabled={selected.length === 0}
                    onClick={() =>
                      void navigate({
                        params: { workspaceId, projectId: selected[0]!.id },
                        to: "/workspaces/$workspaceId/$projectId",
                      })
                    }
                    variant="primary"
                  >
                    Open
                  </Button>
                }
                counter={`(${data.projects.length})`}
              >
                Projects
              </Header>
            }
            items={data.projects}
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

function StatCard({
  label,
  value,
  href,
}: {
  label: string;
  value: number | undefined;
  href: string;
}) {
  return (
    <Link to={href}>
      <SpaceBetween size="xxs">
        <Box color="text-body-secondary" fontSize="body-s">
          {label}
        </Box>
        <Box fontSize="display-l" fontWeight="bold">
          {value ?? "–"}
        </Box>
      </SpaceBetween>
    </Link>
  );
}
