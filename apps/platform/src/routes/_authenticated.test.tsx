import type { SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import type { ProjectWithEnvironmentsResponse } from "@zerverless/contracts";
import { describe, expect, it } from "vitest";

import { buildNavigationItems } from "./_authenticated";

function linkHrefs(items: SideNavigationProps.Item[]): string[] {
  return items
    .filter((item): item is SideNavigationProps.Link => item.type === "link")
    .map((item) => item.href);
}

const project: ProjectWithEnvironmentsResponse = {
  id: "proj_1",
  workspaceId: "ws_1",
  name: "My Project",
  slug: "my-project",
  createdAt: new Date().toISOString(),
  environments: [
    { name: "dev", projectId: "proj_1", status: "not-configured" },
    { name: "prod", projectId: "proj_1", status: "not-configured" },
  ],
} as unknown as ProjectWithEnvironmentsResponse;

describe("buildNavigationItems", () => {
  it("is empty when there's no workspace in scope — the sidebar is hidden entirely there", () => {
    const items = buildNavigationItems({}, undefined, "/workspaces");
    expect(items).toEqual([]);
  });

  it("is just AWS accounts, Members, and Settings outside a project — no duplicate Workspace/Project sections", () => {
    const items = buildNavigationItems({ workspaceId: "ws_1" }, undefined, "/workspaces/ws_1");
    expect(linkHrefs(items)).toEqual([
      "/workspaces/ws_1/connections",
      "/workspaces/ws_1/members",
      "/workspaces/ws_1/settings",
    ]);
  });

  it("shows the five pillars for the current environment, plus AWS accounts — never the other environment's copies", () => {
    const items = buildNavigationItems(
      { workspaceId: "ws_1", projectId: "proj_1", environmentName: "dev" },
      project,
      "/workspaces/ws_1/proj_1/dev/architecture",
    );

    expect(linkHrefs(items)).toEqual([
      "/workspaces/ws_1/proj_1/dev/create",
      "/workspaces/ws_1/proj_1/dev/architecture",
      "/workspaces/ws_1/proj_1/dev/operate",
      "/workspaces/ws_1/proj_1/dev/optimize",
      "/workspaces/ws_1/proj_1/dev/change-plans",
      "/workspaces/ws_1/connections",
      "/workspaces/ws_1/members",
      "/workspaces/ws_1/settings",
    ]);
  });

  it("defaults to the live environment when no environmentName is in the URL", () => {
    const items = buildNavigationItems(
      { workspaceId: "ws_1", projectId: "proj_1" },
      project,
      "/workspaces/ws_1/proj_1",
    );

    expect(linkHrefs(items)).toContain("/workspaces/ws_1/proj_1/prod/create");
  });
});
