import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { FindingsTable } from "../../../../../../../components/findings-table";
import { findingsQueryOptions } from "../../../../../../../lib/queries";
import { insightsClient } from "../../../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/optimize/")(
  {
    beforeLoad: ({ params }) => {
      if (params.environmentName !== "dev" && params.environmentName !== "prod") {
        notFound({ throw: true });
      }
    },
    component: () => {
      const { workspaceId, projectId, environmentName } = Route.useParams();
      return <OptimizePage environmentName={environmentName} projectId={projectId} workspaceId={workspaceId} />;
    },
  },
);

/**
 * Every finding here is a deterministic `packages/checks` result — evidence,
 * impact, and a recommendation are always present (docs/roadmap.md Phase 9).
 * "Generate fix" is the only account-changing action reachable from this
 * page, and it never deploys anything itself — it only produces a Change
 * Plan via the EventBridge handoff to services/deployment (ADR 034), whose
 * review screen is where approval actually happens.
 */
function OptimizePage({
  workspaceId,
  projectId,
  environmentName,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
}) {
  const queryClient = useQueryClient();
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const { data } = useQuery(findingsQueryOptions(workspaceId, { projectId, environmentName, source: "optimize" }));
  const findings = data ?? [];

  async function handleScan(): Promise<void> {
    setScanError(null);
    setScanning(true);
    try {
      await insightsClient.runOptimizationScan(workspaceId, { projectId, environmentName });
      await queryClient.invalidateQueries({
        queryKey: findingsQueryOptions(workspaceId, { projectId, environmentName, source: "optimize" }).queryKey,
      });
    } catch (error) {
      setScanError(error instanceof ApiError ? error.message : "Could not run the optimization scan.");
    } finally {
      setScanning(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Button loading={scanning} onClick={() => void handleScan()} variant="primary">
              Run scan
            </Button>
          }
          description="Cost, security, reliability, performance, and observability checks against your discovered resources."
          variant="h1"
        >
          Optimize
        </Header>

        {scanError && <Alert type="error">{scanError}</Alert>}

        <Container header={<Header counter={`(${findings.length})`} variant="h2">Findings</Header>}>
          <FindingsTable environmentName={environmentName} findings={findings} projectId={projectId} workspaceId={workspaceId} />
        </Container>
      </SpaceBetween>
    </Box>
  );
}
