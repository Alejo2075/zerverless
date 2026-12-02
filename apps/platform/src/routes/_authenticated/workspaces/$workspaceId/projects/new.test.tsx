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

const createProjectMock =
  vi.fn<(workspaceId: string, input: { name: string }) => Promise<unknown>>();
vi.mock("../../../../../lib/sdk", () => ({
  identityClient: { createProject: createProjectMock },
}));

describe("CreateProject", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    createProjectMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function renderRoute() {
    const { CreateProject } = await import("./new");
    return render(<CreateProject workspaceId="ws_123" />);
  }

  it("blocks submit and shows an inline error when the name is empty", async () => {
    const user = userEvent.setup();
    await renderRoute();

    await user.click(screen.getByRole("button", { name: /create project/i }));

    expect(await screen.findByText(/too small/i)).toBeInTheDocument();
    expect(createProjectMock).not.toHaveBeenCalled();
  });

  it("creates the project for the given workspace and navigates to the project home on success", async () => {
    const user = userEvent.setup();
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

    await user.type(screen.getByRole("textbox", { name: /project name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /create project/i }));

    await waitFor(() => {
      expect(createProjectMock).toHaveBeenCalledWith("ws_123", { name: "My app" });
    });
    expect(navigateMock).toHaveBeenCalledWith({
      to: "/workspaces/$workspaceId/$projectId",
      params: { workspaceId: "ws_123", projectId: "proj_1" },
      state: { projectCreated: true },
    });
  });

  it("shows a permission-specific message on a 403 INSUFFICIENT_ROLE failure", async () => {
    const user = userEvent.setup();
    createProjectMock.mockRejectedValue(
      new ApiError(403, "INSUFFICIENT_ROLE", 'Caller lacks the "admin" role required.'),
    );
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /project name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /create project/i }));

    expect(
      await screen.findAllByText(/don't have permission to create a project/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("shows a permission-specific message on a 403 NOT_A_MEMBER failure too", async () => {
    const user = userEvent.setup();
    createProjectMock.mockRejectedValue(new ApiError(403, "NOT_A_MEMBER", "Not a member."));
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /project name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /create project/i }));

    expect(
      await screen.findAllByText(/don't have permission to create a project/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("renders a generic error on an unexpected failure", async () => {
    const user = userEvent.setup();
    createProjectMock.mockRejectedValue(new Error("network down"));
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /project name/i }), "My app");
    await user.click(screen.getByRole("button", { name: /create project/i }));

    expect(
      await screen.findAllByText(/something went wrong creating your project/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
