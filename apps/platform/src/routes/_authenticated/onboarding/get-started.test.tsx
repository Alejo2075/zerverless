import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@zerverless/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return { ...actual, useNavigate: () => navigateMock };
});

const createWorkspaceMock = vi.fn<(input: { name: string; type: string }) => Promise<unknown>>();
const createProjectMock =
  vi.fn<(workspaceId: string, input: { name: string }) => Promise<unknown>>();
vi.mock("../../../lib/sdk", () => ({
  identityClient: {
    createWorkspace: createWorkspaceMock,
    createProject: createProjectMock,
  },
}));

describe("GetStarted", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    createWorkspaceMock.mockReset();
    createProjectMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function renderRoute() {
    const { GetStarted } = await import("./get-started");
    return render(<GetStarted />);
  }

  it("blocks submit and shows an inline error when the name is empty", async () => {
    const user = userEvent.setup();
    await renderRoute();

    await user.click(screen.getByRole("button", { name: /get started/i }));

    expect(await screen.findByText(/too small/i)).toBeInTheDocument();
    expect(createWorkspaceMock).not.toHaveBeenCalled();
    expect(createProjectMock).not.toHaveBeenCalled();
  });

  it("creates a default workspace and the named project, then navigates straight into it", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockResolvedValue({
      id: "ws_123",
      name: "My workspace",
      slug: "my-workspace",
      type: "personal",
      ownerId: "user_1",
      createdAt: new Date().toISOString(),
    });
    createProjectMock.mockResolvedValue({
      id: "proj_1",
      workspaceId: "ws_123",
      name: "My app",
      slug: "my-app",
      createdAt: new Date().toISOString(),
      environments: [
        { projectId: "proj_1", name: "dev", status: "unconfigured" },
        { projectId: "proj_1", name: "prod", status: "unconfigured" },
      ],
    });
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /get started/i }));

    await waitFor(() => {
      expect(createWorkspaceMock).toHaveBeenCalledWith({ name: "My workspace", type: "personal" });
    });
    await waitFor(() => {
      expect(createProjectMock).toHaveBeenCalledWith("ws_123", { name: "My app" });
    });
    expect(navigateMock).toHaveBeenCalledWith({
      to: "/workspaces/$workspaceId/$projectId",
      params: { workspaceId: "ws_123", projectId: "proj_1" },
      state: { projectCreated: true },
    });
  });

  it("renders the API's error message on a 400 INVALID_REQUEST failure", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockRejectedValue(
      new ApiError(400, "INVALID_REQUEST", "name: must be 1-60 characters"),
    );
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /get started/i }));

    expect(
      await screen.findAllByText(/name: must be 1-60 characters/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("renders a generic error on an unexpected failure", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockRejectedValue(new Error("network down"));
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /get started/i }));

    expect(
      await screen.findAllByText(/something went wrong setting things up/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
