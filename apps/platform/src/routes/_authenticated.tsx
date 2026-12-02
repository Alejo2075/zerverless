import AppLayoutToolbar from "@cloudscape-design/components/app-layout-toolbar";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group";
import SideNavigation from "@cloudscape-design/components/side-navigation";
import type { SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import TopNavigation from "@cloudscape-design/components/top-navigation";
import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import type { ProjectWithEnvironmentsResponse, WorkspaceSummary } from "@zerverless/contracts";

import logo from "../../../../brand/logos/horizontal/logo-horizontal-white-on-red.png";
import { redirectToSignIn, redirectToSignOut } from "../auth/hosted-ui";
import { getIdTokenClaims, isAuthenticated } from "../auth/session";
import { workspacesQueryOptions } from "../lib/queries";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async () => {
    if (!isAuthenticated()) {
      await redirectToSignIn();
    }
  },
  component: AuthenticatedLayout,
});

type RouteParams = { workspaceId?: string; projectId?: string; environmentName?: string };

/** The five per-environment pillars, in the order a brand-new user actually
 * moves through them: build something, see what exists, then diagnose and
 * improve it, then review what's pending. Matches one path segment each. */
const PILLAR_SEGMENTS = ["create", "architecture", "operate", "optimize", "change-plans"] as const;
type Pillar = (typeof PILLAR_SEGMENTS)[number];

/** Which pillar page the user is currently on, from the URL alone — used
 * both to keep the sidebar highlighted correctly and to preserve "what am I
 * looking at" when the Testing/Live switcher changes environments. Defaults
 * to Architecture (the closest thing to a project "home"), since a route
 * one level below a pillar (e.g. an investigation or a Change Plan detail)
 * still contains its pillar's segment in the path. */
function currentPillar(pathname: string): Pillar {
  return PILLAR_SEGMENTS.find((segment) => pathname.includes(`/${segment}`)) ?? "architecture";
}

/**
 * Deliberately short and flat — a new user should never see more than a
 * handful of items at once. Workspace-level actions (new project, connect
 * an AWS account) already have their own buttons on the pages "AWS
 * accounts" links to, so they aren't duplicated here; switching workspaces
 * already lives in the top bar's workspace menu, so there's no separate
 * "Workspace" section either. Inside a project, the Testing/Live choice
 * lives in the top bar too (AWS console style — same pattern as the region
 * picker), not as a second copy of every link duplicated per environment.
 */
export function buildNavigationItems(
  params: RouteParams,
  project: ProjectWithEnvironmentsResponse | undefined,
  _pathname: string,
): SideNavigationProps.Item[] {
  if (!params.workspaceId) {
    return [];
  }

  const workspaceId = params.workspaceId;
  const items: SideNavigationProps.Item[] = [];

  if (params.projectId && project) {
    const environmentName = params.environmentName ?? "prod";
    const base = `/workspaces/${workspaceId}/${params.projectId}/${environmentName}`;

    items.push(
      { type: "link", text: "Create", href: `${base}/create` },
      { type: "link", text: "Architecture", href: `${base}/architecture` },
      { type: "link", text: "Operate", href: `${base}/operate` },
      { type: "link", text: "Optimize", href: `${base}/optimize` },
      { type: "link", text: "Change Plans", href: `${base}/change-plans` },
      { type: "divider" },
    );
  }

  items.push(
    { type: "link", text: "AWS accounts", href: `/workspaces/${workspaceId}/connections` },
    { type: "link", text: "Members", href: `/workspaces/${workspaceId}/members` },
    { type: "link", text: "Settings", href: `/workspaces/${workspaceId}/settings` },
  );

  return items;
}

/** Walks the matched routes top-down and derives `{ label, href }` purely
 * from params + the loaderData those routes already fetched — matching the
 * Cloudscape resource-details pattern (Console > Workspaces > page).
 * Deliberately doesn't start with a "Workspaces" crumb — switching or
 * browsing workspaces is entirely the top bar dropdown's job now. */
function buildBreadcrumbItems(
  matches: ReturnType<typeof useMatches>,
  params: RouteParams,
  workspace: WorkspaceSummary | undefined,
  project: ProjectWithEnvironmentsResponse | undefined,
): BreadcrumbGroupProps.Item[] {
  const leaf = matches[matches.length - 1];
  const items: BreadcrumbGroupProps.Item[] = [];

  if (params.workspaceId && workspace) {
    items.push({ text: workspace.name, href: `/workspaces/${params.workspaceId}` });
  }
  if (params.projectId && project) {
    items.push({
      text: project.name,
      href: `/workspaces/${params.workspaceId}/${params.projectId}`,
    });
  }

  switch (leaf?.routeId) {
    case "/_authenticated/workspaces/$workspaceId/":
      items.push({ text: "Projects", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/$projectId/":
      items.push({ text: "Overview", href: leaf.pathname });
      break;
    case "/_authenticated/onboarding/get-started":
      items.push({ text: "Get started", href: leaf.pathname });
      break;
    case "/_authenticated/onboarding/create-workspace":
      items.push({ text: "Create workspace", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/projects/new":
      items.push({ text: "Create project", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/connections/":
      items.push({ text: "AWS accounts", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/members/":
      items.push({ text: "Members", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/settings/":
      items.push({ text: "Settings", href: leaf.pathname });
      break;
    case "/_authenticated/workspaces/$workspaceId/connections/new":
      items.push(
        { text: "AWS accounts", href: `/workspaces/${params.workspaceId}/connections` },
        { text: "Connect AWS account", href: leaf.pathname },
      );
      break;
    case "/_authenticated/workspaces/$workspaceId/connections/$connectionId": {
      const setup = leaf.loaderData as { connection?: { displayName?: string } } | undefined;
      items.push(
        { text: "AWS accounts", href: `/workspaces/${params.workspaceId}/connections` },
        { text: setup?.connection?.displayName ?? "Connection", href: leaf.pathname },
      );
      break;
    }
    case "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/architecture": {
      const envLabel = params.environmentName === "prod" ? "Live" : "Testing";
      items.push(
        { text: envLabel, href: leaf.pathname },
        { text: "Architecture", href: leaf.pathname },
      );
      break;
    }
    case "/_authenticated/workspaces/$workspaceId/$projectId/$environmentName/create":
      items.push({ text: "Create", href: leaf.pathname });
      break;
    default:
      break;
  }

  return items;
}

function AuthenticatedLayout() {
  const email = getIdTokenClaims()?.email;
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const matches = useMatches();
  const params = useParams({ strict: false });

  const workspaceMatch = matches.find(
    (match) => match.routeId === "/_authenticated/workspaces/$workspaceId",
  );
  const projectMatch = matches.find(
    (match) => match.routeId === "/_authenticated/workspaces/$workspaceId/$projectId",
  );
  const workspace = (workspaceMatch?.loaderData as { workspace?: WorkspaceSummary } | undefined)
    ?.workspace;
  const project = (
    projectMatch?.loaderData as { project?: ProjectWithEnvironmentsResponse } | undefined
  )?.project;

  const { data: workspacesData } = useQuery(workspacesQueryOptions());
  const workspaces = workspacesData?.workspaces ?? [];

  const breadcrumbItems = buildBreadcrumbItems(matches, params, workspace, project);
  const navigationItems = buildNavigationItems(params, project, pathname);

  // Keep "AWS accounts" highlighted across its whole feature area (list,
  // wizard, detail), not just the exact list URL.
  const awsAccountsHref = params.workspaceId ? `/workspaces/${params.workspaceId}/connections` : null;
  const activeHref =
    awsAccountsHref && pathname.startsWith(awsAccountsHref) ? awsAccountsHref : pathname;

  // The header always names "where you are": inside a project, that's the
  // project; otherwise it's the workspace. Clicking it goes up one level —
  // switching between workspaces entirely is the top bar's job, not this.
  const sideNavHeader =
    params.workspaceId && params.projectId && project
      ? { href: `/workspaces/${params.workspaceId}/${params.projectId}`, text: project.name }
      : { href: `/workspaces/${params.workspaceId}`, text: workspace?.name ?? "" };

  const inProject = Boolean(params.workspaceId && params.projectId && project);
  const currentEnvironment = params.environmentName === "dev" ? "dev" : "prod";

  return (
    <>
      <TopNavigation
        identity={{
          href: "/",
          logo: { src: logo, alt: "Zerverless" },
        }}
        visualContext="top-navigation"
        utilities={[
          {
            type: "menu-dropdown",
            text: workspace?.name ?? "Workspaces",
            iconName: "folder",
            items: [
              ...workspaces.map((item) => ({ id: `workspace:${item.id}`, text: item.name })),
              { id: "all-workspaces", text: "All workspaces" },
              { id: "create-workspace", text: "Create workspace" },
            ],
            onItemClick: (event) => {
              const id = event.detail.id;
              if (id === "all-workspaces") {
                void navigate({ to: "/workspaces" });
              } else if (id === "create-workspace") {
                void navigate({ to: "/onboarding/create-workspace" });
              } else if (id.startsWith("workspace:")) {
                void navigate({
                  to: "/workspaces/$workspaceId",
                  params: { workspaceId: id.slice("workspace:".length) },
                });
              }
            },
          },
          ...(inProject && params.workspaceId && params.projectId
            ? [
                {
                  type: "menu-dropdown" as const,
                  text: currentEnvironment === "prod" ? "Live" : "Testing",
                  iconName: "globe" as const,
                  ariaLabel: "Switch environment",
                  items: [
                    { id: "dev", text: "Testing", description: "Safe to experiment" },
                    { id: "prod", text: "Live", description: "Production" },
                  ],
                  onItemClick: (event: { detail: { id: string } }) => {
                    const pillar = currentPillar(pathname);
                    void navigate({
                      to: `/workspaces/$workspaceId/$projectId/$environmentName/${pillar}`,
                      params: {
                        workspaceId: params.workspaceId as string,
                        projectId: params.projectId as string,
                        environmentName: event.detail.id,
                      },
                    });
                  },
                },
              ]
            : []),
          {
            type: "menu-dropdown",
            text: email ?? "Account",
            iconName: "user-profile",
            items: [{ id: "sign-out", text: "Sign out" }],
            onItemClick: (event) => {
              if (event.detail.id === "sign-out") redirectToSignOut();
            },
          },
        ]}
      />
      <AppLayoutToolbar
        breadcrumbs={
          <BreadcrumbGroup
            ariaLabel="Breadcrumbs"
            items={breadcrumbItems}
            onFollow={(event) => {
              if (event.detail.external) return;
              event.preventDefault();
              void navigate({ to: event.detail.href });
            }}
          />
        }
        content={<Outlet />}
        navigation={
          params.workspaceId ? (
            <SideNavigation
              activeHref={activeHref}
              header={sideNavHeader}
              items={navigationItems}
              onFollow={(event) => {
                if (event.detail.external) return;
                event.preventDefault();
                void navigate({ to: event.detail.href });
              }}
            />
          ) : undefined
        }
        navigationHide={!params.workspaceId}
        toolsHide
      />
    </>
  );
}
