import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    useNavigate: () => navigateMock,
  };
});

const listWorkspacesMock = vi.fn();
vi.mock("../../../lib/sdk", () => ({
  identityClient: { listWorkspaces: listWorkspacesMock },
}));

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Suspense fallback="Loading…">{ui}</Suspense>
    </QueryClientProvider>,
  );
}

describe("WorkspacesHub", () => {
  beforeEach(() => {
    listWorkspacesMock.mockReset();
    navigateMock.mockReset();
  });

  it("shows the create-workspace CTA when there are no workspaces", async () => {
    listWorkspacesMock.mockResolvedValue({ workspaces: [] });

    const { WorkspacesHub } = await import("./index");
    renderWithQuery(<WorkspacesHub />);

    expect(await screen.findByText(/don't have a workspace yet/i)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /create workspace/i })[0]).toHaveAttribute(
      "href",
      "/onboarding/create-workspace",
    );
  });

  it("renders each workspace's name, role, and slug", async () => {
    listWorkspacesMock.mockResolvedValue({
      workspaces: [
        {
          id: "ws_1",
          name: "Acme",
          slug: "acme",
          type: "personal",
          ownerId: "user_1",
          createdAt: new Date().toISOString(),
          role: "owner",
        },
      ],
    });

    const { WorkspacesHub } = await import("./index");
    renderWithQuery(<WorkspacesHub />);

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
    expect(screen.getByText("owner")).toBeInTheDocument();
  });

  it("opens the selected workspace via the header action, not a per-row button", async () => {
    const user = userEvent.setup();
    listWorkspacesMock.mockResolvedValue({
      workspaces: [
        {
          id: "ws_1",
          name: "Acme",
          slug: "acme",
          type: "personal",
          ownerId: "user_1",
          createdAt: new Date().toISOString(),
          role: "owner",
        },
      ],
    });

    const { WorkspacesHub } = await import("./index");
    renderWithQuery(<WorkspacesHub />);

    await screen.findByText("Acme");
    const openButton = screen.getByRole("button", { name: /^open$/i });
    expect(openButton).toBeDisabled();

    await user.click(screen.getByRole("radio"));
    expect(openButton).toBeEnabled();

    await user.click(openButton);
    expect(navigateMock).toHaveBeenCalledWith({
      params: { workspaceId: "ws_1" },
      to: "/workspaces/$workspaceId",
    });
  });
});
