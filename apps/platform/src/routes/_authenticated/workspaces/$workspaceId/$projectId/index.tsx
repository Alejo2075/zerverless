import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";

import { EnvironmentAssignment } from "../../../../../components/environment-assignment";
import { connectionsQueryOptions, projectQueryOptions } from "../../../../../lib/queries";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/$projectId/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      projectQueryOptions(params.workspaceId, params.projectId),
    ),
  component: () => {
    const { workspaceId, projectId } = Route.useParams();
    return <ProjectHome projectId={projectId} workspaceId={workspaceId} />;
  },
});

interface ProjectHomeProps {
  workspaceId: string;
  projectId: string;
}

/** The project's permanent home — reached both right after creation and on
 * every later visit, so it re-fetches the project rather than relying on
 * anything passed from the create-project form. The "Project created" alert
 * is the one thing that IS one-shot, gated on router history state set by
 * that form's navigate() call. */
export function ProjectHome({ workspaceId, projectId }: ProjectHomeProps) {
  const justCreated = useRouterState({
    select: (state) => state.location.state.projectCreated === true,
  });
  const { data: project } = useSuspenseQuery(projectQueryOptions(workspaceId, projectId));
  const { data: connectionsData } = useQuery(connectionsQueryOptions(workspaceId));
  // A project always has both environments underneath, but a new user only
  // sees "Live" to start — adding a separate testing copy is opt-in below,
  // not a second mandatory step.
  const [showTesting, setShowTesting] = useState(false);

  // Only connections that can actually be assigned (ADR 004 — connected or
  // degraded, i.e. validated at least once) show up in the environment pickers.
  const usableConnections = (connectionsData?.connections ?? []).filter(
    (connection) => connection.status === "connected" || connection.status === "degraded",
  );

  const liveEnvironment = project.environments.find((environment) => environment.name === "prod");
  const testingEnvironment = project.environments.find((environment) => environment.name === "dev");
  const testingConfigured = testingEnvironment?.status === "configured";

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header description={project.slug} variant="h1">
          {project.name}
        </Header>

        {justCreated && (
          <Alert header="Project created" type="success">
            {project.name} is ready. Connect an AWS account below to start using it.
          </Alert>
        )}

        <ColumnLayout columns={2}>
          <Container header={<Header variant="h2">Create with AI</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                Describe what you want to build and Zerverless will design and generate it — no AWS account
                needed until you're ready to deploy.
              </Box>
              <Link
                params={{ workspaceId, projectId, environmentName: "prod" }}
                to="/workspaces/$workspaceId/$projectId/$environmentName/create"
              >
                <Button variant="primary">Create</Button>
              </Link>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Connect an AWS account</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                This is where Zerverless will look for {project.name}'s infrastructure.
              </Box>
              {usableConnections.length === 0 ? (
                <Link params={{ workspaceId }} to="/workspaces/$workspaceId/connections/new">
                  <Button>Connect AWS account</Button>
                </Link>
              ) : (
                <SpaceBetween size="m">
                  {liveEnvironment && (
                    <EnvironmentAssignment
                      connections={usableConnections}
                      environment={liveEnvironment}
                      projectId={projectId}
                      workspaceId={workspaceId}
                    />
                  )}
                  {testingEnvironment && (showTesting || testingConfigured) && (
                    <EnvironmentAssignment
                      connections={usableConnections}
                      environment={testingEnvironment}
                      projectId={projectId}
                      workspaceId={workspaceId}
                    />
                  )}
                  {testingEnvironment && !showTesting && !testingConfigured && (
                    <Button onClick={() => setShowTesting(true)} variant="link">
                      Add a separate testing environment
                    </Button>
                  )}
                  <Link params={{ workspaceId }} to="/workspaces/$workspaceId/connections/new">
                    Connect another account
                  </Link>
                </SpaceBetween>
              )}
            </SpaceBetween>
          </Container>
        </ColumnLayout>
      </SpaceBetween>
    </Box>
  );
}
