import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { workspacesQueryOptions } from "../../../lib/queries";

/** Workspace-scope layout: resolves `$workspaceId` against the same cached
 * list the top-bar switcher and /workspaces picker use (there is no
 * `getWorkspace(id)` endpoint), so `workspaceId` is on the URL and never
 * has to be remembered from browsing history. A stale/inaccessible id
 * (bookmark, removed from workspace) redirects silently to /workspaces —
 * confirmed UX choice; friendlier for the common "stale link" case even
 * though it can't distinguish that from a real permissions error. */
export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId")({
  loader: async ({ context, params }) => {
    const { workspaces } = await context.queryClient.ensureQueryData(workspacesQueryOptions());
    const workspace = workspaces.find((w) => w.id === params.workspaceId);
    if (!workspace) {
      redirect({ to: "/workspaces", throw: true });
    }
    return { workspace };
  },
  component: () => <Outlet />,
});
