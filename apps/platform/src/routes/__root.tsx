import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: RootNotFound,
  errorComponent: RootErrorBoundary,
});

/** Bare shell — deliberately no auth check here, so /auth/callback can
 * render for a signed-out user mid-sign-in. Auth guarding happens in
 * _authenticated.tsx instead. */
function RootLayout() {
  return <Outlet />;
}

function RootNotFound() {
  return (
    <Box margin="l">
      <Alert header="Page not found" type="warning">
        The page you&apos;re looking for doesn&apos;t exist.
      </Alert>
    </Box>
  );
}

function RootErrorBoundary({ error }: { error: Error }) {
  return (
    <Box margin="l">
      <Alert header="Something went wrong" type="error">
        {error.message}
      </Alert>
    </Box>
  );
}
