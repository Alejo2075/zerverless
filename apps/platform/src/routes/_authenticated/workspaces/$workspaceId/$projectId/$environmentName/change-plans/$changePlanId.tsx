import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import type { ChangePlanResponse, DeploymentResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { changePlanQueryOptions, deploymentsQueryOptions } from "../../../../../../../lib/queries";
import { deploymentClient } from "../../../../../../../lib/sdk";

export const Route = createFileRoute(
  "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/change-plans/$changePlanId",
)({
  beforeLoad: ({ params }) => {
    if (params.environmentName !== "dev" && params.environmentName !== "prod") {
      notFound({ throw: true });
    }
  },
  component: () => {
    const { workspaceId, changePlanId } = Route.useParams();
    return <ChangePlanReviewPage changePlanId={changePlanId} workspaceId={workspaceId} />;
  },
});

/** Every account change — Create, Operate, or Optimize alike — stops here until a human approves it (ADR 005/027). */
export function ChangePlanReviewPage({ workspaceId, changePlanId }: { workspaceId: string; changePlanId: string }) {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectForm, setShowRejectForm] = useState(false);

  const changePlanQuery = useQuery({
    ...changePlanQueryOptions(workspaceId, changePlanId),
    refetchInterval: (query) =>
      ["validating", "deploying", "verifying"].includes(query.state.data?.status ?? "") ? 3000 : false,
  });
  const plan: ChangePlanResponse | undefined = changePlanQuery.data;

  const deploymentsQuery = useQuery({
    ...deploymentsQueryOptions(workspaceId, { changePlanId }),
    refetchInterval: (query) => ((query.state.data ?? []).some((d) => !isDeploymentFinished(d)) ? 3000 : false),
  });
  const deployments = deploymentsQuery.data ?? [];

  function refreshDeployments(): void {
    void queryClient.invalidateQueries({ queryKey: deploymentsQueryOptions(workspaceId, { changePlanId }).queryKey });
  }

  function setPlanData(updated: ChangePlanResponse): void {
    queryClient.setQueryData(changePlanQueryOptions(workspaceId, changePlanId).queryKey, updated);
  }

  async function handleApprove(): Promise<void> {
    setActionError(null);
    setActing(true);
    try {
      const { changePlan } = await deploymentClient.approveChangePlan(workspaceId, changePlanId);
      setPlanData(changePlan);
      refreshDeployments();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not approve this Change Plan.");
    } finally {
      setActing(false);
    }
  }

  async function handleRedeploy(): Promise<void> {
    setActionError(null);
    setActing(true);
    try {
      await deploymentClient.redeployChangePlan(workspaceId, changePlanId);
      refreshDeployments();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not redeploy this Change Plan.");
    } finally {
      setActing(false);
    }
  }

  async function handleReject(): Promise<void> {
    if (!rejectReason.trim()) return;
    setActionError(null);
    setActing(true);
    try {
      const updated = await deploymentClient.rejectChangePlan(workspaceId, changePlanId, rejectReason.trim());
      setPlanData(updated);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not reject this Change Plan.");
    } finally {
      setActing(false);
    }
  }

  if (!plan) {
    return (
      <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
        <StatusIndicator type="loading">Loading…</StatusIndicator>
      </Box>
    );
  }

  const canDecide = plan.status === "ready-for-review";
  const validationOk = Boolean(
    plan.validation?.typeCheckPassed && plan.validation.testsPassed && plan.validation.cdkSynthPassed,
  );
  const deploymentRunning = deployments.some((d) => !isDeploymentFinished(d));

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          actions={
            canDecide ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button loading={acting} onClick={() => setShowRejectForm(true)} variant="normal">
                  Reject
                </Button>
                <Button
                  disabled={!validationOk}
                  loading={acting}
                  onClick={() => void handleApprove()}
                  variant="primary"
                >
                  Approve &amp; Deploy
                </Button>
              </SpaceBetween>
            ) : plan.status === "completed" ? (
              <Button
                disabled={deploymentRunning}
                loading={acting}
                onClick={() => void handleRedeploy()}
                variant="normal"
              >
                Redeploy this version
              </Button>
            ) : undefined
          }
          description={plan.summary}
          variant="h1"
        >
          {plan.title}
        </Header>

        {actionError && <Alert type="error">{actionError}</Alert>}
        {canDecide && !validationOk && (
          <Alert type="warning">
            This Change Plan didn&apos;t pass validation (type check, tests, and CDK synth), so it can&apos;t be
            approved. Reject it and generate a corrected one.
          </Alert>
        )}

        <Container header={<Header variant="h2">Status</Header>}>
          <StatusIndicator
            type={
              plan.status === "failed" || plan.status === "rejected"
                ? "error"
                : plan.status === "completed"
                  ? "success"
                  : "in-progress"
            }
          >
            {plan.status}
          </StatusIndicator>
          {plan.status === "rejected" && plan.rejectedReason && (
            <Box color="text-status-inactive" fontSize="body-s" padding={{ top: "xs" }}>
              Rejected: {plan.rejectedReason}
            </Box>
          )}
          {plan.status === "failed" && plan.error && (
            <SpaceBetween size="xs">
              <Box color="text-status-error" fontSize="body-s" padding={{ top: "xs" }}>
                {plan.error.message}
              </Box>
              {plan.error.recovery && (
                <Alert header="How to recover" type="info">
                  {plan.error.recovery}
                </Alert>
              )}
            </SpaceBetween>
          )}
        </Container>

        {showRejectForm && canDecide && (
          <Container header={<Header variant="h3">Reject this Change Plan</Header>}>
            <SpaceBetween size="s">
              <textarea
                onChange={(event) => setRejectReason(event.target.value)}
                placeholder="Why are you rejecting this?"
                rows={3}
                style={{ width: "100%" }}
                value={rejectReason}
              />
              <Button disabled={!rejectReason.trim()} loading={acting} onClick={() => void handleReject()} variant="primary">
                Confirm reject
              </Button>
            </SpaceBetween>
          </Container>
        )}

        {plan.validation && (
          <Container header={<Header variant="h2">Validation</Header>}>
            <SpaceBetween size="s">
              <SpaceBetween direction="horizontal" size="l">
                <StatusIndicator type={plan.validation.typeCheckPassed ? "success" : "error"}>
                  Type check {plan.validation.typeCheckPassed ? "passed" : "failed"}
                </StatusIndicator>
                <StatusIndicator type={plan.validation.testsPassed ? "success" : "error"}>
                  Tests {plan.validation.testsPassed ? "passed" : "failed"}
                </StatusIndicator>
                <StatusIndicator type={plan.validation.cdkSynthPassed ? "success" : "error"}>
                  CDK synth {plan.validation.cdkSynthPassed ? "passed" : "failed"}
                </StatusIndicator>
              </SpaceBetween>
              {plan.validation.messages.map((message, index) => (
                <Box color="text-body-secondary" fontSize="body-s" key={index}>
                  <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{message}</pre>
                </Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        <Container header={<Header variant="h2">Impact</Header>}>
          <SpaceBetween size="xxs">
            <Box>Estimated AWS cost impact: {plan.estimatedAwsCostImpact || "—"}</Box>
            <Box>Estimated AI usage: {plan.estimatedUsage || "—"}</Box>
          </SpaceBetween>
        </Container>

        {plan.affectedResources.length > 0 && (
          <Container header={<Header variant="h2">Affected resources</Header>}>
            <SpaceBetween size="xxs">
              {plan.affectedResources.map((resource) => (
                <Box key={resource}>{resource}</Box>
              ))}
            </SpaceBetween>
          </Container>
        )}

        <Container header={<Header variant="h2">Deployment steps</Header>}>
          <SpaceBetween size="xxs">
            {plan.deploymentSteps.map((step, index) => (
              <Box key={index}>{step.description}</Box>
            ))}
          </SpaceBetween>
        </Container>

        <Container header={<Header variant="h2">Verification steps</Header>}>
          <SpaceBetween size="xxs">
            {plan.verificationSteps.map((step, index) => (
              <Box key={index}>{step.description}</Box>
            ))}
          </SpaceBetween>
        </Container>

        <Container header={<Header variant="h2">Rollback</Header>}>
          <Box>{plan.rollbackInformation || "—"}</Box>
        </Container>

        {deployments.length > 0 && (
          <Table<DeploymentResponse>
            columnDefinitions={[
              {
                id: "status",
                header: "Status",
                cell: (d) => (
                  <StatusIndicator type={deploymentIndicator(d)}>{d.status}</StatusIndicator>
                ),
              },
              {
                id: "trigger",
                header: "Trigger",
                cell: (d) => (d.trigger === "redeploy" ? "Redeploy" : "Approval"),
              },
              {
                id: "verification",
                header: "Verification",
                cell: (d) => d.verificationStatus ?? "not-run",
              },
              { id: "started", header: "Started", cell: (d) => new Date(d.startedAt).toLocaleString() },
              {
                id: "completed",
                header: "Completed",
                cell: (d) => (d.completedAt ? new Date(d.completedAt).toLocaleString() : "—"),
              },
              {
                id: "details",
                header: "Details",
                cell: (d) => (
                  <SpaceBetween size="xxs">
                    {d.error && <Box color="text-status-error">{d.error.message}</Box>}
                    {d.recoveryInformation && <Box fontSize="body-s">{d.recoveryInformation}</Box>}
                    {d.outputs.length > 0 && (
                      <Box fontSize="body-s">
                        {d.outputs.map((output) => `${output.key}: ${output.value}`).join(" · ")}
                      </Box>
                    )}
                    {d.logsUrl && (
                      <Link external href={d.logsUrl}>
                        Runner logs
                      </Link>
                    )}
                  </SpaceBetween>
                ),
              },
            ]}
            header={<Header variant="h2">Deployments</Header>}
            items={deployments}
            variant="container"
            wrapLines
          />
        )}
      </SpaceBetween>
    </Box>
  );
}

const FINISHED_DEPLOYMENT_STATUSES = ["succeeded", "failed", "rolled-back"];

function isDeploymentFinished(deployment: DeploymentResponse): boolean {
  return FINISHED_DEPLOYMENT_STATUSES.includes(deployment.status);
}

function deploymentIndicator(deployment: DeploymentResponse): "success" | "error" | "in-progress" {
  if (deployment.status === "succeeded") return "success";
  if (deployment.status === "failed" || deployment.status === "rolled-back") return "error";
  return "in-progress";
}
