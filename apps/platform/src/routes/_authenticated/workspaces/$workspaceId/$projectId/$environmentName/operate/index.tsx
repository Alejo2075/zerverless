import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import PromptInput from "@cloudscape-design/components/prompt-input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { FindingsTable } from "../../../../../../../components/findings-table";
import { findingsQueryOptions } from "../../../../../../../lib/queries";
import { insightsClient } from "../../../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/operate/")(
  {
    beforeLoad: ({ params }) => {
      if (params.environmentName !== "dev" && params.environmentName !== "prod") {
        notFound({ throw: true });
      }
    },
    component: () => {
      const { workspaceId, projectId, environmentName } = Route.useParams();
      return <OperatePage environmentName={environmentName} projectId={projectId} workspaceId={workspaceId} />;
    },
  },
);

/** Operate's on-demand "explain this" entry point plus its Finding history — strictly read-only (docs/product.md). */
function OperatePage({
  workspaceId,
  projectId,
  environmentName,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
}) {
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const { data } = useQuery(findingsQueryOptions(workspaceId, { projectId, environmentName, source: "operate" }));
  const findings = data ?? [];

  async function handleAsk(): Promise<void> {
    const content = question.trim();
    if (!content) return;
    setAskError(null);
    setAsking(true);
    try {
      const investigation = await insightsClient.startInvestigation(workspaceId, {
        projectId,
        environmentName,
        question: content,
      });
      void navigate({
        params: { workspaceId, projectId, environmentName, investigationId: investigation.id },
        to: "/workspaces/$workspaceId/$projectId/$environmentName/operate/investigations/$investigationId",
      });
    } catch (error) {
      setAskError(error instanceof ApiError ? error.message : "Could not start the investigation.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            <Link
              params={{ workspaceId, projectId, environmentName }}
              to="/workspaces/$workspaceId/$projectId/$environmentName/operate/monitoring-config"
            >
              <Button>Continuous monitoring settings</Button>
            </Link>
          }
          description="Ask about an issue and Zerverless will investigate using logs, metrics, configuration, and deployment history."
          variant="h1"
        >
          Operate
        </Header>

        <Container header={<Header variant="h2">Ask about an issue</Header>}>
          <SpaceBetween size="s">
            {askError && <Alert type="error">{askError}</Alert>}
            <PromptInput
              actionButtonAriaLabel="Investigate"
              actionButtonIconName="search"
              disableActionButton={asking || !question.trim()}
              onAction={() => void handleAsk()}
              onChange={(event) => setQuestion(event.detail.value)}
              placeholder="e.g. Why did checkout start failing an hour ago?"
              value={question}
            />
          </SpaceBetween>
        </Container>

        <Container header={<Header counter={`(${findings.length})`} variant="h2">Findings</Header>}>
          <FindingsTable environmentName={environmentName} findings={findings} projectId={projectId} workspaceId={workspaceId} />
        </Container>
      </SpaceBetween>
    </Box>
  );
}
