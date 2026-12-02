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
vi.mock("../../../lib/sdk", () => ({
  identityClient: { createWorkspace: createWorkspaceMock },
}));

describe("CreateWorkspace", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    createWorkspaceMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function renderRoute() {
    const { CreateWorkspace } = await import("./create-workspace");
    return render(<CreateWorkspace />);
  }

  it("blocks submit and shows an inline error when the name is empty", async () => {
    const user = userEvent.setup();
    await renderRoute();

    await user.click(screen.getByRole("button", { name: /create workspace/i }));

    expect(await screen.findByText(/too small/i)).toBeInTheDocument();
    expect(createWorkspaceMock).not.toHaveBeenCalled();
  });

  it("creates the workspace and navigates to the new-project form with its id on success", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockResolvedValue({
      id: "ws_123",
      name: "Acme",
      slug: "acme",
      type: "personal",
      ownerId: "user_1",
      createdAt: new Date().toISOString(),
    });
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /workspace name/i }), "Acme");
    await user.click(screen.getByRole("button", { name: /create workspace/i }));

    await waitFor(() => {
      expect(createWorkspaceMock).toHaveBeenCalledWith({ name: "Acme", type: "personal" });
    });
    expect(navigateMock).toHaveBeenCalledWith({
      to: "/workspaces/$workspaceId/projects/new",
      params: { workspaceId: "ws_123" },
    });
  });

  it("renders the API's error message on a 400 INVALID_REQUEST failure", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockRejectedValue(
      new ApiError(400, "INVALID_REQUEST", "name: must be 1-60 characters"),
    );
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /workspace name/i }), "Acme");
    await user.click(screen.getByRole("button", { name: /create workspace/i }));

    // Form's top-level errorText renders in more than one place (a visible
    // banner plus an accessibility-only announcement) — assert at least one
    // match rather than a single unique element.
    expect(await screen.findAllByText(/name: must be 1-60 characters/i)).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("renders a generic error on an unexpected failure", async () => {
    const user = userEvent.setup();
    createWorkspaceMock.mockRejectedValue(new Error("network down"));
    await renderRoute();

    await user.type(screen.getByRole("textbox", { name: /workspace name/i }), "Acme");
    await user.click(screen.getByRole("button", { name: /create workspace/i }));

    expect(
      await screen.findAllByText(/something went wrong creating your workspace/i),
    ).not.toHaveLength(0);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
