import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { useEffect, useState } from "react";

import { projectsQueryOptions, workspacesQueryOptions } from "../../../../../lib/queries";
import { identityClient } from "../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/settings/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(projectsQueryOptions(params.workspaceId)),
  component: () => {
    const { workspaceId } = Route.useParams();
    return <WorkspaceSettings workspaceId={workspaceId} />;
  },
});

function WorkspaceSettings({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: workspacesData } = useQuery(workspacesQueryOptions());
  const workspace = workspacesData?.workspaces.find((item) => item.id === workspaceId);
  const { data: projectsData } = useQuery(projectsQueryOptions(workspaceId));
  const projectCount = projectsData?.projects.length ?? 0;

  const [name, setName] = useState(workspace?.name ?? "");
  useEffect(() => {
    if (workspace) setName(workspace.name);
  }, [workspace]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canManage = workspace?.role === "owner" || workspace?.role === "admin";
  const isOwner = workspace?.role === "owner";

  async function handleRename(): Promise<void> {
    setSaveError(null);
    setSaveMessage(null);
    if (!name.trim()) {
      setSaveError("Give this workspace a name.");
      return;
    }

    setSaving(true);
    try {
      await identityClient.updateWorkspace(workspaceId, { name });
      setSaveMessage("Saved.");
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    } catch (error) {
      setSaveError(error instanceof ApiError ? error.message : "Couldn't rename this workspace.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(): Promise<void> {
    setDeleteError(null);
    setDeleting(true);
    try {
      await identityClient.deleteWorkspace(workspaceId);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      await navigate({ to: "/workspaces" });
    } catch (error) {
      setDeleteError(
        error instanceof ApiError ? error.message : "Couldn't delete this workspace.",
      );
      setDeleting(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header description="Manage this workspace's name and lifecycle." variant="h1">
          Settings
        </Header>

        <Container header={<Header variant="h2">General</Header>}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleRename();
            }}
          >
            <SpaceBetween size="m">
              {saveError && <Alert type="error">{saveError}</Alert>}
              {saveMessage && <Alert type="success">{saveMessage}</Alert>}
              <FormField label="Workspace name">
                <Input
                  disabled={!canManage}
                  onChange={(event) => setName(event.detail.value)}
                  value={name}
                />
              </FormField>
              {canManage && (
                <Button loading={saving} variant="primary">
                  Save changes
                </Button>
              )}
            </SpaceBetween>
          </form>
        </Container>

        {isOwner && (
          <Container header={<Header variant="h2">Danger zone</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                {projectCount > 0
                  ? `Delete every project in this workspace first — ${projectCount} project${projectCount === 1 ? "" : "s"} still here.`
                  : "Deleting a workspace removes it, its members, and any pending invitations. This can't be undone."}
              </Box>
              <Box>
                <Button
                  disabled={projectCount > 0}
                  onClick={() => setConfirmingDelete(true)}
                  variant="normal"
                >
                  Delete workspace
                </Button>
              </Box>
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>

      <Modal
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setConfirmingDelete(false)} variant="link">
              Cancel
            </Button>
            <Button loading={deleting} onClick={() => void handleDelete()} variant="primary">
              Delete workspace
            </Button>
          </SpaceBetween>
        }
        header="Delete this workspace?"
        onDismiss={() => setConfirmingDelete(false)}
        visible={confirmingDelete}
      >
        <SpaceBetween size="s">
          <Box>This permanently removes the workspace, its members, and any pending invitations.</Box>
          {deleteError && <Alert type="error">{deleteError}</Alert>}
        </SpaceBetween>
      </Modal>
    </Box>
  );
}
