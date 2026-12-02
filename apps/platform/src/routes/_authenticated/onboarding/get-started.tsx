import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { projectNameSchema } from "@zerverless/validation";
import { type FormEvent, useState } from "react";

import { identityClient } from "../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/onboarding/get-started")({
  component: GetStarted,
});

/** First-run screen for a brand-new user (zero workspaces) — asks one
 * question, not two. A workspace is still created underneath (nothing else
 * in the app works without one), but with a default name the user never
 * has to think about; the explicit "create a workspace" flow only shows up
 * later, from the workspace switcher, for someone who deliberately wants a
 * second one. Exported so it's directly testable without a full router
 * harness — same pattern as CreateWorkspace/CreateProject. */
export function GetStarted() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(currentName: string): boolean {
    const result = projectNameSchema.safeParse(currentName);
    if (!result.success) {
      setNameError(result.error.issues[0]?.message ?? "Enter a name.");
      return false;
    }
    setNameError(null);
    return true;
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitError(null);
    if (!validate(name)) return;

    setSubmitting(true);
    try {
      const workspace = await identityClient.createWorkspace({
        name: "My workspace",
        type: "personal",
      });
      const project = await identityClient.createProject(workspace.id, { name });
      await navigate({
        to: "/workspaces/$workspaceId/$projectId",
        params: { workspaceId: workspace.id, projectId: project.id },
        state: { projectCreated: true },
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "Something went wrong setting things up. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <form onSubmit={(event) => void handleSubmit(event)}>
        <Form
          actions={
            <Button loading={submitting} variant="primary">
              Get started
            </Button>
          }
          errorText={submitError}
          header={
            <Header description="You can rename it later — this just gets you started." variant="h1">
              What are you building?
            </Header>
          }
        >
          <Container>
            <SpaceBetween size="l">
              <FormField
                constraintText="1-60 characters."
                errorText={nameError}
                label="Name"
              >
                <Input
                  onChange={(event) => {
                    setName(event.detail.value);
                    if (nameError) validate(event.detail.value);
                  }}
                  placeholder="My application"
                  value={name}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </Box>
  );
}
