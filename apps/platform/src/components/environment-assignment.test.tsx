import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  };
});

const assignEnvironmentAccountMock = vi.fn();
vi.mock("../lib/sdk", () => ({
  identityClient: { assignEnvironmentAccount: assignEnvironmentAccountMock },
}));

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient();
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const connection = {
  id: "conn_1",
  workspaceId: "ws_1",
  awsAccountId: "123456789012",
  displayName: "Production",
  templateVersion: 1,
  bootstrapQualifier: "hnb659fds",
  allowedRegions: ["eu-west-1", "us-east-1"],
  status: "connected" as const,
  createdAt: new Date().toISOString(),
  createdBy: "user_1",
};

const unconfiguredEnvironment = {
  projectId: "proj_1",
  name: "prod" as const,
  status: "unconfigured" as const,
};

const configuredEnvironment = {
  projectId: "proj_1",
  name: "dev" as const,
  status: "configured" as const,
  awsConnectionId: "conn_1",
  region: "eu-west-1",
};

describe("EnvironmentAssignment", () => {
  beforeEach(() => {
    assignEnvironmentAccountMock.mockReset();
  });

  it("shows an unconfigured environment as pending, with no region preselected", async () => {
    const { EnvironmentAssignment } = await import("./environment-assignment");
    renderWithQuery(
      <EnvironmentAssignment
        connections={[connection]}
        environment={unconfiguredEnvironment}
        projectId="proj_1"
        workspaceId="ws_1"
      />,
    );

    expect(screen.getByText("Unconfigured")).toBeInTheDocument();
    expect(screen.getByText(/live/i)).toBeInTheDocument();
  });

  it("shows a configured environment as configured", async () => {
    const { EnvironmentAssignment } = await import("./environment-assignment");
    renderWithQuery(
      <EnvironmentAssignment
        connections={[connection]}
        environment={configuredEnvironment}
        projectId="proj_1"
        workspaceId="ws_1"
      />,
    );

    expect(screen.getByText("Configured")).toBeInTheDocument();
    expect(screen.getByText(/testing/i)).toBeInTheDocument();
  });

  it("shows an error rather than submitting when nothing is selected", async () => {
    const user = userEvent.setup();

    const { EnvironmentAssignment } = await import("./environment-assignment");
    renderWithQuery(
      <EnvironmentAssignment
        connections={[connection]}
        environment={unconfiguredEnvironment}
        projectId="proj_1"
        workspaceId="ws_1"
      />,
    );

    await user.click(screen.getByRole("button", { name: /assign/i }));

    expect(await screen.findByText(/choose both an aws account and a region/i)).toBeInTheDocument();
    expect(assignEnvironmentAccountMock).not.toHaveBeenCalled();
  });
});
