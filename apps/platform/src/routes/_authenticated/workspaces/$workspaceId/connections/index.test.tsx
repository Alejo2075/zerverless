import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  };
});

const listAwsConnectionsMock = vi.fn();
vi.mock("../../../../../lib/sdk", () => ({
  connectionsClient: { listAwsConnections: listAwsConnectionsMock },
}));

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Suspense fallback="Loading…">{ui}</Suspense>
    </QueryClientProvider>,
  );
}

const makeConnection = (overrides: Partial<Record<string, unknown>> = {}) => ({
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
  ...overrides,
});

describe("ConnectionsList", () => {
  beforeEach(() => {
    listAwsConnectionsMock.mockReset();
  });

  it("shows an empty state with no connections", async () => {
    listAwsConnectionsMock.mockResolvedValue({ connections: [] });

    const { ConnectionsList } = await import("./index");
    renderWithQuery(<ConnectionsList workspaceId="ws_1" />);

    expect(await screen.findByText(/no aws accounts connected yet/i)).toBeInTheDocument();
  });

  it("renders one card per connection with its status", async () => {
    listAwsConnectionsMock.mockResolvedValue({
      connections: [
        makeConnection({ id: "conn_1", displayName: "Production", status: "connected" }),
        makeConnection({ id: "conn_2", displayName: "Staging", status: "degraded" }),
      ],
    });

    const { ConnectionsList } = await import("./index");
    renderWithQuery(<ConnectionsList workspaceId="ws_1" />);

    expect(await screen.findByText("Production")).toBeInTheDocument();
    expect(screen.getByText("Staging")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("Read-only")).toBeInTheDocument();
  });

  it("links to the new-connection route", async () => {
    listAwsConnectionsMock.mockResolvedValue({ connections: [] });

    const { ConnectionsList } = await import("./index");
    renderWithQuery(<ConnectionsList workspaceId="ws_1" />);

    await screen.findByText(/no aws accounts connected yet/i);
    const links = screen.getAllByRole("link", { name: /connect aws account/i });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "/workspaces/$workspaceId/connections/new");
    }
  });
});
