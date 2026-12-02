import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { CATEGORY_LABEL, SEVERITY_COLOR, STATUS_INDICATOR, STATUS_LABEL } from "../../../../../../../components/findings-table";
import { findingQueryOptions } from "../../../../../../../lib/queries";
import { insightsClient } from "../../../../../../../lib/sdk";

interface FindingDetailSearch {
  projectId: string;
  environmentName: string;
}

function validateSearch(search: Record<string, unknown>): FindingDetailSearch {
  return {
    projectId: typeof search.projectId === "string" ? search.projectId : "",
    environmentName: typeof search.environmentName === "string" ? search.environmentName : "",
  };
}

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/findings/$findingId",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  validateSearch,
  component: () => {
    const { workspaceId, findingId } = Route.useParams();
    const { projectId, environmentName } = Route.useSearch();
    return (
      <FindingDetailPage
        environmentName={environmentName}
        findingId={findingId}
        projectId={projectId}
        workspaceId={workspaceId}
      />
    );
  },
});

/** Shared by Operate and Optimize (ADR 029) — one Finding entity, one detail screen, regardless of source. */
function FindingDetailPage({
  workspaceId,
  findingId,
  projectId,
  environmentName,
}: {
  workspaceId: string;
  findingId: string;
  projectId: string;
  environmentName: string;
}) {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const { data: finding } = useQuery(findingQueryOptions(workspaceId, findingId, { projectId, environmentName }));

  function setFindingData(updated: NonNullable<typeof finding>): void {
    queryClient.setQueryData(findingQueryOptions(workspaceId, findingId, { projectId, environmentName }).queryKey, updated);
  }

  async function handleGenerateFix(): Promise<void> {
    setActionError(null);
    setActing(true);
    try {
      const updated = await insightsClient.generateCorrection(workspaceId, findingId, { projectId, environmentName });
      setFindingData(updated);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not generate a correction.");
    } finally {
      setActing(false);
    }
  }

  async function handleUpdateStatus(status: "resolved" | "dismissed"): Promise<void> {
    setActionError(null);
    setActing(true);
    try {
      const updated = await insightsClient.updateFindingStatus(workspaceId, findingId, { status, projectId, environmentName });
      setFindingData(updated);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not update this finding.");
    } finally {
      setActing(false);
    }
  }

  if (!finding) {
    return (
      <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
        <StatusIndicator type="loading">Loading…</StatusIndicator>
      </Box>
    );
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            finding.status !== "resolved" &&
            finding.status !== "dismissed" && (
              <SpaceBetween direction="horizontal" size="xs">
                <Button loading={acting} onClick={() => void handleUpdateStatus("dismissed")}>
                  Dismiss
                </Button>
                <Button loading={acting} onClick={() => void handleUpdateStatus("resolved")}>
                  Mark resolved
                </Button>
                {finding.source === "optimize" && !finding.changePlanId && (
                  <Button loading={acting} onClick={() => void handleGenerateFix()} variant="primary">
                    Generate fix
                  </Button>
                )}
              </SpaceBetween>
            )
          }
          description={finding.explanation}
          variant="h1"
        >
          {CATEGORY_LABEL[finding.category]}
        </Header>

        {actionError && <Alert type="error">{actionError}</Alert>}

        <Container>
          <KeyValuePairs
            columns={4}
            items={[
              {
                label: "Status",
                value: (
                  <StatusIndicator type={STATUS_INDICATOR[finding.status]}>
                    {STATUS_LABEL[finding.status]}
                  </StatusIndicator>
                ),
              },
              {
                label: "Severity",
                value: <Badge color={SEVERITY_COLOR[finding.severity]}>{finding.severity}</Badge>,
              },
              { label: "Confidence", value: finding.confidence },
              { label: "Detected", value: new Date(finding.createdAt).toLocaleString() },
            ]}
          />
          {finding.changePlanId && (
            <Box padding={{ top: "s" }}>
              <Link
                params={{
                  workspaceId,
                  projectId,
                  environmentName,
                  changePlanId: finding.changePlanId,
                }}
                to="/workspaces/$workspaceId/$projectId/$environmentName/change-plans/$changePlanId"
              >
                Review the generated Change Plan
              </Link>
            </Box>
          )}
        </Container>

        <Container header={<Header variant="h2">Impact</Header>}>
          <Box>{finding.impact}</Box>
        </Container>

        <Container header={<Header variant="h2">Recommendation</Header>}>
          <Box>{finding.recommendation}</Box>
        </Container>

        {finding.evidence.length > 0 && (
          <Container header={<Header variant="h2">Evidence</Header>}>
            <SpaceBetween size="xs">
              {finding.evidence.map((item, index) => (
                <Box fontSize="body-s" key={index}>
                  <strong>[{item.kind}]</strong> {item.summary}
                </Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        {finding.relatedResources.length > 0 && (
          <Container header={<Header variant="h2">Related resources</Header>}>
            <SpaceBetween size="xxs">
              {finding.relatedResources.map((resource) => (
                <Box fontSize="body-s" key={resource}>
                  {resource}
                </Box>
              ))}
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
    </Box>
  );
}
