import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError } from "@zerverless/sdk";
import { workspaceNameSchema } from "@zerverless/validation";
import { type FormEvent, useState } from "react";

import { identityClient } from "../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/onboarding/create-workspace")({
  component: CreateWorkspace,
});

type WorkspaceType = "personal" | "shared";

/** Exported (not just used via Route.options.component) so it's directly
 * testable without a full router harness — same pattern as AuthCallback. */
export function CreateWorkspace() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [type, setType] = useState<WorkspaceType>("personal");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(currentName: string): boolean {
    const result = workspaceNameSchema.safeParse(currentName);
    if (!result.success) {
      setNameError(result.error.issues[0]?.message ?? "Enter a workspace name.");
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
      const workspace = await identityClient.createWorkspace({ name, type });
      await navigate({
        to: "/workspaces/$workspaceId/projects/new",
        params: { workspaceId: workspace.id },
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "Something went wrong creating your workspace. Please try again.",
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
              Create workspace
            </Button>
          }
          errorText={submitError}
          header={<Header variant="h1">Create a workspace</Header>}
        >
          <Container>
            <SpaceBetween size="l">
              <FormField
                constraintText="1-60 characters."
                errorText={nameError}
                label="Workspace name"
              >
                <Input
                  onChange={(event) => {
                    setName(event.detail.value);
                    if (nameError) validate(event.detail.value);
                  }}
                  placeholder="Acme"
                  value={name}
                />
              </FormField>

              <FormField label="Workspace type" stretch>
                <RadioGroup
                  items={[
                    {
                      value: "personal",
                      label: "Personal",
                      description: "Just for you.",
                    },
                    {
                      value: "shared",
                      label: "Shared",
                      description: "For your team — invite members after creating it.",
                    },
                  ]}
                  onChange={(event) => {
                    setType(event.detail.value as WorkspaceType);
                  }}
                  value={type}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </Box>
  );
}
