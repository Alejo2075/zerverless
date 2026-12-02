import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let routerState: { location: { state: { projectCreated?: boolean } } } = {
  location: { state: {} },
};

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    useRouterState: <T,>({ select }: { select: (state: typeof routerState) => T }) =>
      select(routerState),
  };
});

const getProjectMock = vi.fn();
const listAwsConnectionsMock = vi.fn();
vi.mock("../../../../../lib/sdk", () => ({
  identityClient: { getProject: getProjectMock },
  connectionsClient: {
    listAwsConnections: listAwsConnectionsMock,
  },
}));

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Suspense fallback="Loading…">{ui}</Suspense>
    </QueryClientProvider>,
  );
}

describe("ProjectHome", () => {
  beforeEach(() => {
    getProjectMock.mockReset();
    listAwsConnectionsMock.mockReset();
    listAwsConnectionsMock.mockResolvedValue({ connections: [] });
    routerState = { location: { state: {} } };
  });

  it("shows the project name and a real entry point to connect AWS", async () => {
    getProjectMock.mockResolvedValue({
      id: "proj_1",
      workspaceId: "ws_1",
      name: "My app",
      slug: "my-app",
      createdAt: new Date().toISOString(),
      environments: [
        { projectId: "proj_1", name: "dev", status: "unconfigured" },
        { projectId: "proj_1", name: "prod", status: "unconfigured" },
      ],
    });

    const { ProjectHome } = await import("./index");
    renderWithQuery(<ProjectHome projectId="proj_1" workspaceId="ws_1" />);

    expect(await screen.findByRole("heading", { name: "My app" })).toBeInTheDocument();
    expect(getProjectMock).toHaveBeenCalledWith("ws_1", "proj_1");
    expect(screen.queryByText("Project created")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /connect aws account/i })).toBeInTheDocument();
  });

  it("shows the one-shot 'Project created' alert only when router state says so", async () => {
    routerState = { location: { state: { projectCreated: true } } };
    getProjectMock.mockResolvedValue({
      id: "proj_1",
      workspaceId: "ws_1",
      name: "My app",
      slug: "my-app",
      createdAt: new Date().toISOString(),
      environments: [
        { projectId: "proj_1", name: "dev", status: "unconfigured" },
        { projectId: "proj_1", name: "prod", status: "unconfigured" },
      ],
    });

    const { ProjectHome } = await import("./index");
    renderWithQuery(<ProjectHome projectId="proj_1" workspaceId="ws_1" />);

    expect(await screen.findByText("Project created")).toBeInTheDocument();
  });

  it("shows environment assignment controls once an AWS account is usable", async () => {
    getProjectMock.mockResolvedValue({
      id: "proj_1",
      workspaceId: "ws_1",
      name: "My app",
      slug: "my-app",
      createdAt: new Date().toISOString(),
      environments: [
        { projectId: "proj_1", name: "dev", status: "unconfigured" },
        { projectId: "proj_1", name: "prod", status: "unconfigured" },
      ],
    });
    listAwsConnectionsMock.mockResolvedValue({
      connections: [
        {
          id: "conn_1",
          workspaceId: "ws_1",
          awsAccountId: "123456789012",
          displayName: "Production",
          templateVersion: 1,
          bootstrapQualifier: "hnb659fds",
          allowedRegions: ["eu-west-1"],
          status: "connected",
          createdAt: new Date().toISOString(),
          createdBy: "user_1",
        },
      ],
    });

    const { ProjectHome } = await import("./index");
    renderWithQuery(<ProjectHome projectId="proj_1" workspaceId="ws_1" />);

    expect(await screen.findByText(/Live/)).toBeInTheDocument();
    expect(screen.queryByText(/Testing/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^assign$/i })).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: /add a separate testing environment/i }),
    ).toBeInTheDocument();
  });

  it("reveals the testing environment on request", async () => {
    const user = userEvent.setup();
    getProjectMock.mockResolvedValue({
      id: "proj_1",
      workspaceId: "ws_1",
      name: "My app",
      slug: "my-app",
      createdAt: new Date().toISOString(),
      environments: [
        { projectId: "proj_1", name: "dev", status: "unconfigured" },
        { projectId: "proj_1", name: "prod", status: "unconfigured" },
      ],
    });
    listAwsConnectionsMock.mockResolvedValue({
      connections: [
        {
          id: "conn_1",
          workspaceId: "ws_1",
          awsAccountId: "123456789012",
          displayName: "Production",
          templateVersion: 1,
          bootstrapQualifier: "hnb659fds",
          allowedRegions: ["eu-west-1"],
          status: "connected",
          createdAt: new Date().toISOString(),
          createdBy: "user_1",
        },
      ],
    });

    const { ProjectHome } = await import("./index");
    renderWithQuery(<ProjectHome projectId="proj_1" workspaceId="ws_1" />);

    await screen.findByText(/Live/);
    await user.click(screen.getByRole("button", { name: /add a separate testing environment/i }));

    expect(screen.getByText(/Testing/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^assign$/i })).toHaveLength(2);
  });
});
