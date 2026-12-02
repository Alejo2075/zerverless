import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { ChangePlanResponse } from "@zerverless/contracts";

import { changePlansQueryOptions } from "../../../../../../../lib/queries";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/change-plans/",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, projectId, environmentName } = Route.useParams();
    return <ChangePlansPage environmentName={environmentName} projectId={projectId} workspaceId={workspaceId} />;
  },
});

const STATUS_INDICATOR: Record<ChangePlanResponse["status"], StatusIndicatorProps.Type> = {
  draft: "pending",
  validating: "in-progress",
  "ready-for-review": "info",
  approved: "in-progress",
  deploying: "in-progress",
  verifying: "in-progress",
  completed: "success",
  rejected: "stopped",
  failed: "error",
  cancelled: "stopped",
};

const STATUS_LABEL: Record<ChangePlanResponse["status"], string> = {
  draft: "Draft",
  validating: "Validating…",
  "ready-for-review": "Ready for review",
  approved: "Approved",
  deploying: "Deploying…",
  verifying: "Verifying…",
  completed: "Completed",
  rejected: "Rejected",
  failed: "Failed",
  cancelled: "Cancelled",
};

const ORIGIN_LABEL: Record<ChangePlanResponse["origin"], string> = {
  generation: "Create",
  "insights-operate": "Operate",
  "insights-optimize": "Optimize",
};

function ChangePlansPage({
  workspaceId,
  projectId,
  environmentName,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
}) {
  const { data } = useQuery(changePlansQueryOptions(workspaceId, { projectId, environmentName }));
  const changePlans = data ?? [];

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          counter={`(${changePlans.length})`}
          description="Every reviewable, AI-generated proposal for this environment — from Create, Operate, or Optimize."
          variant="h1"
        >
          Change Plans
        </Header>

        <Table
          columnDefinitions={[
            {
              id: "title",
              header: "Title",
              cell: (item) => (
                <Link
                  params={{ workspaceId, projectId, environmentName, changePlanId: item.id }}
                  to="/workspaces/$workspaceId/$projectId/$environmentName/change-plans/$changePlanId"
                >
                  {item.title}
                </Link>
              ),
              isRowHeader: true,
            },
            {
              id: "origin",
              header: "From",
              cell: (item) => <Badge>{ORIGIN_LABEL[item.origin]}</Badge>,
            },
            {
              id: "status",
              header: "Status",
              cell: (item) => (
                <StatusIndicator type={STATUS_INDICATOR[item.status]}>
                  {STATUS_LABEL[item.status]}
                </StatusIndicator>
              ),
            },
            {
              id: "environment",
              header: "Environment",
              cell: () => (environmentName === "prod" ? "Live" : "Testing"),
            },
            { id: "createdAt", header: "Created", cell: (item) => new Date(item.createdAt).toLocaleString() },
          ]}
          empty={<Box color="text-body-secondary">No Change Plans yet for this environment.</Box>}
          items={changePlans}
          variant="container"
        />
      </SpaceBetween>
    </Box>
  );
}
