import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";

import { projectQueryOptions } from "../../../../lib/queries";

/** Project-scope layout: resolves `$projectId` via getProject (already 404s
 * via ApiError for a bad workspaceId/projectId pair) and provides the
 * project (name, environments) to children and to the sidebar/breadcrumbs
 * via loaderData. A bad pair redirects silently to /workspaces, same
 * confirmed UX choice as the workspace layout above it. */
export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/$projectId")({
  loader: async ({ context, params }) => {
    try {
      const project = await context.queryClient.ensureQueryData(
        projectQueryOptions(params.workspaceId, params.projectId),
      );
      return { project };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        redirect({ to: "/workspaces", throw: true });
      }
      throw error;
    }
  },
  component: () => <Outlet />,
});
