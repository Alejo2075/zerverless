import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Toggle from "@cloudscape-design/components/toggle";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import type { FindingResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useEffect, useState } from "react";

import { monitoringConfigQueryOptions } from "../../../../../../../lib/queries";
import { insightsClient } from "../../../../../../../lib/sdk";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/operate/monitoring-config",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, projectId, environmentName } = Route.useParams();
    return <MonitoringConfigPage environmentName={environmentName} projectId={projectId} workspaceId={workspaceId} />;
  },
});

const ALL_CATEGORIES: FindingResponse["category"][] = [
  "cost",
  "security",
  "reliability",
  "performance",
  "scalability",
  "observability",
];

/** docs/product.md → AI usage budgets: monitoring runs spend Bedrock tokens in this installation's own AWS account, capped by this budget (ADR 032, ADR 036). This form is the only control surface for it. */
function MonitoringConfigPage({
  workspaceId,
  projectId,
  environmentName,
}: {
  workspaceId: string;
  projectId: string;
  environmentName: string;
}) {
  const queryClient = useQueryClient();
  const { data } = useQuery(monitoringConfigQueryOptions(workspaceId, { projectId, environmentName }));

  const [enabled, setEnabled] = useState(false);
  const [scheduleExpression, setScheduleExpression] = useState("rate(1 day)");
  const [creditBudgetPerRun, setCreditBudgetPerRun] = useState("5");
  const [creditBudgetPerMonth, setCreditBudgetPerMonth] = useState("100");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.enabled);
    setScheduleExpression(data.scheduleExpression);
    setCreditBudgetPerRun(String(data.creditBudgetPerRun));
    setCreditBudgetPerMonth(String(data.creditBudgetPerMonth));
  }, [data]);

  async function handleSave(): Promise<void> {
    setSaveError(null);
    setSaving(true);
    try {
      const updated = await insightsClient.putMonitoringConfig(workspaceId, {
        projectId,
        environmentName,
        enabled,
        scheduleExpression,
        creditBudgetPerRun: Number(creditBudgetPerRun),
        creditBudgetPerMonth: Number(creditBudgetPerMonth),
        categories: ALL_CATEGORIES,
      });
      queryClient.setQueryData(monitoringConfigQueryOptions(workspaceId, { projectId, environmentName }).queryKey, updated);
    } catch (error) {
      setSaveError(error instanceof ApiError ? error.message : "Could not save the monitoring configuration.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          description="The monitoring agent never modifies workloads — it only detects findings, within the AI usage budget you set here. Bedrock usage is billed to this installation's AWS account."
          variant="h1"
        >
          Continuous monitoring
        </Header>

        <Container>
          <SpaceBetween size="m">
            {saveError && <Alert type="error">{saveError}</Alert>}
            <Toggle checked={enabled} onChange={(event) => setEnabled(event.detail.checked)}>
              Enable continuous monitoring for this environment
            </Toggle>
            <SpaceBetween size="xs">
              <Box fontWeight="bold">Schedule (EventBridge rate expression)</Box>
              <Input
                onChange={(event) => setScheduleExpression(event.detail.value)}
                placeholder="rate(1 day)"
                value={scheduleExpression}
              />
            </SpaceBetween>
            <SpaceBetween size="xs">
              <Box fontWeight="bold">AI usage budget per run (units — one monitoring run uses 1)</Box>
              <Input
                inputMode="numeric"
                onChange={(event) => setCreditBudgetPerRun(event.detail.value)}
                type="number"
                value={creditBudgetPerRun}
              />
            </SpaceBetween>
            <SpaceBetween size="xs">
              <Box fontWeight="bold">AI usage budget per month (units)</Box>
              <Input
                inputMode="numeric"
                onChange={(event) => setCreditBudgetPerMonth(event.detail.value)}
                type="number"
                value={creditBudgetPerMonth}
              />
            </SpaceBetween>
            <Button loading={saving} onClick={() => void handleSave()} variant="primary">
              Save
            </Button>
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </Box>
  );
}
