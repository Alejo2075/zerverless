import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getProjectMock = vi.fn();
const listAwsConnectionsMock = vi.fn();
const startGenerationSessionMock = vi.fn();
const sendGenerationMessageMock = vi.fn();
const getGenerationSessionMock = vi.fn();

vi.mock("../../../../../../lib/sdk", () => ({
  identityClient: { getProject: getProjectMock },
  connectionsClient: { listAwsConnections: listAwsConnectionsMock },
  generationClient: {
    startGenerationSession: startGenerationSessionMock,
    sendGenerationMessage: sendGenerationMessageMock,
    getGenerationSession: getGenerationSessionMock,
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

describe("CreatePage", () => {
  beforeEach(() => {
    getProjectMock.mockReset();
    listAwsConnectionsMock.mockReset();
    startGenerationSessionMock.mockReset();
    sendGenerationMessageMock.mockReset();
    getGenerationSessionMock.mockReset();
    // A background refetch may fire once `enabled` flips true — keep it
    // returning something valid so it can't clobber the state asserted below.
    getGenerationSessionMock.mockResolvedValue({
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      status: "chatting",
      messages: [
        { id: "m1", role: "user", content: "Build an orders API", createdAt: new Date().toISOString() },
        {
          id: "m2",
          role: "assistant",
          content: "Sure — tell me more.",
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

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
    listAwsConnectionsMock.mockResolvedValue({ connections: [] });
  });

  it("shows an empty prompt before any message is sent", async () => {
    const { CreatePage } = await import("./create");
    renderWithQuery(<CreatePage environmentName="prod" projectId="proj_1" workspaceId="ws_1" />);

    expect(
      await screen.findByText(/tell zerverless what you want to build/i),
    ).toBeInTheDocument();
  });

  it("starts a session and sends the first message", async () => {
    const user = userEvent.setup();
    const now = new Date().toISOString();
    startGenerationSessionMock.mockResolvedValue({
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      status: "chatting",
      messages: [],
      createdAt: now,
      updatedAt: now,
    });
    sendGenerationMessageMock.mockResolvedValue({
      id: "gen_1",
      workspaceId: "ws_1",
      projectId: "proj_1",
      environmentName: "prod",
      status: "chatting",
      messages: [
        { id: "m1", role: "user", content: "Build an orders API", createdAt: now },
        { id: "m2", role: "assistant", content: "Sure — tell me more.", createdAt: now },
      ],
      createdAt: now,
      updatedAt: now,
    });

    const { CreatePage } = await import("./create");
    renderWithQuery(<CreatePage environmentName="prod" projectId="proj_1" workspaceId="ws_1" />);

    const input = await screen.findByPlaceholderText(/describe what you want to build/i);
    await user.type(input, "Build an orders API");
    await user.click(screen.getByRole("button", { name: /send/i }));

    // Appears twice on purpose — once in the transcript, once in the hidden
    // LiveRegion that announces new assistant replies to screen readers.
    expect(await screen.findAllByText("Sure — tell me more.")).not.toHaveLength(0);
    expect(startGenerationSessionMock).toHaveBeenCalledWith("ws_1", {
      projectId: "proj_1",
      environmentName: "prod",
    });
    expect(sendGenerationMessageMock).toHaveBeenCalledWith("ws_1", "gen_1", {
      content: "Build an orders API",
    });
  });
});
