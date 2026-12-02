import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";

import { investigationQueryOptions } from "../../../../../../../../lib/queries";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/operate/investigations/$investigationId",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, investigationId } = Route.useParams();
    return <InvestigationPage investigationId={investigationId} workspaceId={workspaceId} />;
  },
});

/** docs/architecture.md: "Zerverless distinguishes facts, hypotheses, and uncertainty" — each section here is a distinct, separately-labeled list, never merged. */
function InvestigationPage({ workspaceId, investigationId }: { workspaceId: string; investigationId: string }) {
  const { data: investigation } = useQuery({
    ...investigationQueryOptions(workspaceId, investigationId),
    refetchInterval: (query) =>
      query.state.data?.status === "collecting" || query.state.data?.status === "analyzing" ? 3000 : false,
  });

  if (!investigation) {
    return (
      <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
        <StatusIndicator type="loading">Loading…</StatusIndicator>
      </Box>
    );
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header description={investigation.question} variant="h1">
          Investigation
        </Header>

        {(investigation.status === "collecting" || investigation.status === "analyzing") && (
          <StatusIndicator type="in-progress">{investigation.status}…</StatusIndicator>
        )}
        {investigation.status === "failed" && (
          <StatusIndicator type="error">{investigation.error?.message ?? "Investigation failed."}</StatusIndicator>
        )}

        {investigation.facts.length > 0 && (
          <Container header={<Header variant="h2">Facts</Header>}>
            <SpaceBetween size="xxs">
              {investigation.facts.map((fact, index) => (
                <Box key={index}>{fact}</Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        {investigation.hypotheses.length > 0 && (
          <Container header={<Header variant="h2">Hypotheses</Header>}>
            <SpaceBetween size="xxs">
              {investigation.hypotheses.map((hypothesis, index) => (
                <Box key={index}>
                  {hypothesis.statement} <i>({hypothesis.confidence} confidence)</i>
                </Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        {investigation.probableCauses.length > 0 && (
          <Container header={<Header variant="h2">Probable causes</Header>}>
            <SpaceBetween size="xxs">
              {investigation.probableCauses.map((cause, index) => (
                <Box key={index}>{cause}</Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        {investigation.recommendedNextActions.length > 0 && (
          <Container header={<Header variant="h2">Recommended next actions</Header>}>
            <SpaceBetween size="xxs">
              {investigation.recommendedNextActions.map((action, index) => (
                <Box key={index}>{action}</Box>
              ))}
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
    </Box>
  );
}
