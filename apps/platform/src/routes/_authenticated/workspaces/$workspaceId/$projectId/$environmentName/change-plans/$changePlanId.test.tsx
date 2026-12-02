import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getChangePlanMock = vi.fn();
const listDeploymentsMock = vi.fn();
const approveChangePlanMock = vi.fn();
const redeployChangePlanMock = vi.fn();

vi.mock("../../../../../../../lib/sdk", () => ({
  deploymentClient: {
    getChangePlan: getChangePlanMock,
    listDeployments: listDeploymentsMock,
    approveChangePlan: approveChangePlanMock,
    redeployChangePlan: redeployChangePlanMock,
    rejectChangePlan: vi.fn(),
  },
}));

const now = new Date().toISOString();

function plan(overrides: Record<string, unknown> = {}) {
  return {
    id: "cp_1",
    workspaceId: "ws_1",
    projectId: "proj_1",
    environmentName: "dev",
    origin: "generation",
    originId: "proj_gen_1",
    status: "ready-for-review",
    title: "Orders API",
    summary: "Adds the orders API",
    s3Bucket: "b",
    s3Prefix: "p/",
    applicationCodeChanges: [],
    cdkChanges: [],
    configurationChanges: [],
    iamChanges: [],
    affectedResources: [],
    infrastructureDiff: [],
    validation: { cdkSynthPassed: true, typeCheckPassed: true, testsPassed: true, messages: [] },
    estimatedAwsCostImpact: "",
    estimatedUsage: "",
    deploymentSteps: [],
    verificationSteps: [],
    rollbackInformation: "",
    requestedBy: "user_1",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const deployment = {
  id: "dep_1",
  workspaceId: "ws_1",
  projectId: "proj_1",
  environmentName: "dev",
  changePlanId: "cp_1",
  awsConnectionId: "conn_1",
  requestedBy: "user_1",
  approvedBy: "user_1",
  trigger: "approval",
  status: "succeeded",
  runner: { codeBuildProjectName: "deploy" },
  outputs: [{ key: "ApiUrl", value: "https://api.example.com" }],
  verificationStatus: "passed",
  startedAt: now,
  completedAt: now,
};

async function renderPage(ui?: ReactNode) {
  const { ChangePlanReviewPage } = await import("./$changePlanId");
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui ?? <ChangePlanReviewPage changePlanId="cp_1" workspaceId="ws_1" />}
    </QueryClientProvider>,
  );
}

describe("ChangePlanReviewPage", () => {
  beforeEach(() => {
    getChangePlanMock.mockReset();
    listDeploymentsMock.mockReset().mockResolvedValue([]);
    approveChangePlanMock.mockReset();
    redeployChangePlanMock.mockReset();
  });

  it("blocks approval when tests failed during validation", async () => {
    getChangePlanMock.mockResolvedValue(
      plan({
        validation: {
          cdkSynthPassed: true,
          typeCheckPassed: true,
          testsPassed: false,
          messages: [],
        },
      }),
    );
    await renderPage();

    expect(await screen.findByText("Tests failed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Approve/ })).toBeDisabled();
  });

  it("approves a validated plan", async () => {
    getChangePlanMock.mockResolvedValue(plan());
    approveChangePlanMock.mockResolvedValue({
      changePlan: plan({ status: "deploying" }),
      deployment,
    });
    await renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /Approve/ }));

    expect(approveChangePlanMock).toHaveBeenCalledWith("ws_1", "cp_1");
  });

  it("shows deployment history and offers a redeploy for a completed plan", async () => {
    getChangePlanMock.mockResolvedValue(plan({ status: "completed" }));
    listDeploymentsMock.mockResolvedValue([deployment]);
    redeployChangePlanMock.mockResolvedValue({
      changePlan: plan({ status: "completed" }),
      deployment,
    });
    await renderPage();

    expect(await screen.findByText("ApiUrl: https://api.example.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Redeploy this version" }));
    expect(redeployChangePlanMock).toHaveBeenCalledWith("ws_1", "cp_1");
  });

  it("shows recovery guidance for a failed deployment", async () => {
    getChangePlanMock.mockResolvedValue(
      plan({
        status: "failed",
        error: {
          reason: "verification-failed",
          message: "Post-deployment verification failed.",
          recovery: "Check the stack events.",
        },
      }),
    );
    await renderPage();

    expect(await screen.findByText("Post-deployment verification failed.")).toBeInTheDocument();
    expect(screen.getByText("Check the stack events.")).toBeInTheDocument();
  });
});
